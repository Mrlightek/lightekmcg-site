# frozen_string_literal: true

require "digest"
require "json"
require "securerandom"

module Studio
  module Compute
    class CloudIngest
      class Blocked < StandardError; end
      QUEUE = "studio_ingest"
      KINDS = %w[image audio video].freeze
      CAPABILITY = "studio.workspace.asset.import"
      SCOPE = "studio_cloud_ingest_v1"
      Lifecycle = CloudIngestLifecycle

      def self.enabled? = ENV["STUDIO_CLOUD_BACKBONE"] == "1"
      def self.private?(asset) = asset.file.attached? && asset.file.blob.service_name == "studio_minio"
      def self.route?(asset) = enabled? && KINDS.include?(asset.kind) && private?(asset)
      # A guest on the 2013 Mac is not independent physical capacity. Never
      # enable live ingest there until a host-wide shared admission gate exists.
      def self.dedicated_host? = ENV["STUDIO_CLOUD_HOST_MODE"] == "dedicated"
      def self.dispatch_enabled? = enabled? && dedicated_host?

      def self.enqueue!(asset, actor: asset.owner, retry_failed: false)
        return StudioAssetIngestJob.perform_later(asset.id) unless private?(asset)
        unless route?(asset) && dispatch_enabled?
          if asset.owner_id == actor.id
            asset.with_lock do
              asset.update!(status: "failed", error_message: "CLOUD_DISPATCH_BLOCKED") unless Lifecycle.current(asset) || asset.status == "ready"
            end
          end
          raise Blocked, "CLOUD_DISPATCH_BLOCKED: dedicated host not verified"
        end
        return if Lifecycle::ACTIVE.include?(Lifecycle.state(Lifecycle.current(asset)))
        attempt = Lifecycle.reserve!(asset, actor: actor, retry_failed: retry_failed)
        # Reservation must commit before any broker message can be delivered.
        ActiveRecord.after_all_transactions_commit { submit!(asset, attempt) } if attempt
      rescue ::Gatekeeper::AuthorizationDenied
        if asset.owner_id == actor.id
          asset.with_lock do
            asset.update!(status: "failed", error_message: "GATEKEEPER_DENIED") unless Lifecycle.current(asset) || asset.status == "ready"
          end
        end
        raise
      end

      def self.authorize!(asset, attempt, phase:)
        # The real Gatekeeper is mandatory, including in acceptance tests.
        ::Gatekeeper.authorize_capability!(capability: CAPABILITY, subject: asset, context: {
          authorization_scope: SCOPE, phase: phase, actor_id: attempt.fetch("actor_id"),
          site_id: attempt.fetch("site_id"), owner_id: attempt.fetch("owner_id"),
          asset_id: asset.id, blob_id: attempt.fetch("blob_id"), attempt_id: attempt.fetch("id"),
          dispatch_id: Lifecycle.event(attempt)&.fetch("dispatch_id", nil)
        })
      end

      def self.submit!(asset, attempt, delay: nil)
        dispatch = Lifecycle.event(attempt).fetch("dispatch_id")
        scheduled = StudioCloudIngestJob.set(wait: delay).perform_later(asset.id, attempt.fetch("id"), dispatch) if delay
        scheduled ||= StudioCloudIngestJob.perform_later(asset.id, attempt.fetch("id"), dispatch) unless delay
        # Adapter acceptance is not execution. If the broker response is lost,
        # the persisted reservation remains; expiry reconciles it safely.
        raise Blocked, "QUEUE_SUBMISSION_UNCERTAIN" unless scheduled && scheduled.successfully_enqueued?
        StudioAsset.transaction do
          locked = StudioAsset.lock("FOR UPDATE SKIP LOCKED").find_by(id: asset.id)
          next unless locked
          fresh = Lifecycle.current(locked)
          next unless Lifecycle.matches?(fresh, attempt["id"], dispatch) && %w[queued retrying].include?(Lifecycle.state(fresh)) && !Lifecycle.expired?(fresh)
          Lifecycle.append!(locked, fresh, Lifecycle.state(fresh), dispatch: dispatch,
            expires: Lifecycle::QUEUE_TTL, delivery: "accepted")
        end
      end

      def self.image
        pin = ENV.fetch("STUDIO_MEDIA_WORKER_IMAGE", "")
        raise Blocked, "WORKER_UNVERIFIED" unless pin.match?(/\Asha256:[a-f0-9]{64}\z/)
        pin
      end

      def self.run!(asset, attempt)
        raise Blocked, "CLOUD_DISPATCH_BLOCKED" unless dispatch_enabled? && ENV["STUDIO_CLOUD_INGEST_WORKER"] == "1"
        raise Blocked, "CLOUD_DISPATCH_BLOCKED" unless Rails.env.production? && RUBY_PLATFORM.include?("linux")
        authorize!(asset, attempt, phase: "execute")
        CpuProfile.with_slot do
          pin = image
          actual = MediaProcess.run!([ "docker", "image", "inspect", "--format", "{{.Id}}", pin ], timeout: 10).strip
          raise Blocked, "WORKER_UNVERIFIED" unless actual == pin
          MediaProcess.run!([ "python3", Rails.root.join("lib/scripts/studio_cloud_admission.py").to_s,
            MediaProcess.temp_root, asset.file.blob.byte_size.to_s ], timeout: 10)
          MediaProcess.temporary_directory("cloud-probe-") do |root|
            result = MediaProcess.run!([ "python3", Rails.root.join("lib/scripts/studio_cloud_media_probe.py").to_s,
              root, "--docker-image", pin ], timeout: 130)
            receipt = JSON.parse(result)
            artifact = File.join(root, "probe.mp4")
            raise Blocked, "WORKER_RECEIPT_INVALID" unless receipt["container_image"] == pin &&
              receipt.values_at("width", "height", "frames") == [ 128, 160, 12 ] &&
              bounds_verified?(receipt["bounds"]) &&
              File.size(artifact) == receipt["bytes"] && receipt["bytes"].positive? &&
              Digest::SHA256.file(artifact).hexdigest == receipt["sha256"] &&
              JSON.parse(File.read(File.join(root, "receipt.json"))) == receipt
            yield receipt
          end
        end
      end

      def self.bounds_verified?(bounds)
        return false unless bounds.is_a?(Hash)
        memory, swap, quota, period, pids = bounds.values_at("memory_bytes", "swap_bytes", "cpu_quota", "cpu_period", "pids")
        [ memory, swap, quota, period, pids ].all? { |value| value.is_a?(Integer) } &&
          memory.between?(1, 2 * 1024**3) && swap.zero? && quota.positive? && quota <= period && pids.between?(1, 128)
      end

      def self.perform!(asset, id, dispatch)
        attempt = Lifecycle.claim!(asset, id, dispatch)
        return unless attempt
        run!(asset, attempt) do |probe|
          asset.with_lock do
            fresh = Lifecycle.current(asset)
            raise Blocked, "WORKER_LEASE_LOST" unless Lifecycle.matches?(fresh, id, dispatch) &&
              Lifecycle.state(fresh) == "leasing" && !Lifecycle.expired?(fresh)
            authorize!(asset, fresh, phase: "execute")
            Lifecycle.append!(asset, fresh, "running", dispatch: dispatch, expires: Lifecycle::LEASE_TTL)
          end
          # Keep an exclusive DB row lock until artifact readback and terminal
          # receipt commit. Reconciliation skips this lock, even after expiry.
          asset.with_lock do
            fresh = Lifecycle.current(asset)
            raise Blocked, "WORKER_LEASE_LOST" unless Lifecycle.matches?(fresh, id, dispatch) &&
              Lifecycle.state(fresh) == "running" && !Lifecycle.expired?(fresh)
            authorize!(asset, fresh, phase: "execute")
            Studio::Assets::Ingestor.call(asset, cloud_admitted: true)
            receipt = verify_artifacts!(asset, fresh, probe)
            authorize!(asset, fresh, phase: "execute")
            raise Blocked, "WORKER_LEASE_LOST" if Lifecycle.expired?(fresh)
            Lifecycle.append!(asset, fresh, "succeeded", dispatch: dispatch, receipt: receipt)
          end
        end
      rescue CpuProfile::Busy
        retry_busy!(asset, id, dispatch) if attempt
      rescue StandardError => error
        raise unless attempt
        code = case error
        when ::Gatekeeper::AuthorizationDenied then "GATEKEEPER_DENIED"
        when Blocked then error.message.match?(/\A[A-Z_]+\z/) ? error.message : "CLOUD_ADMISSION_BLOCKED"
        else
          %w[WORKER_BOUNDS_UNVERIFIED STORAGE_ADMISSION_PAUSED INSUFFICIENT_SCRATCH_RESERVATION].find { |value| error.message.include?(value) } ||
            "MEDIA_EXECUTION_FAILED"
        end
        # Do not store raw stderr, file names, tokens or prompts in metadata.
        asset.reload.with_lock do
          fresh = Lifecycle.current(asset)
          if Lifecycle.matches?(fresh, id, dispatch) && Lifecycle::ACTIVE.include?(Lifecycle.state(fresh))
            Lifecycle.append!(asset, fresh, "dead_letter", dispatch: dispatch, code: code,
              retry_allowed: Lifecycle.state(fresh) == "leasing" && %w[GATEKEEPER_DENIED CLOUD_DISPATCH_BLOCKED WORKER_UNVERIFIED WORKER_BOUNDS_UNVERIFIED STORAGE_ADMISSION_PAUSED INSUFFICIENT_SCRATCH_RESERVATION].include?(code))
          end
        end
      end

      def self.retry_busy!(asset, id, dispatch)
        next_attempt = nil
        asset.with_lock do
          fresh = Lifecycle.current(asset)
          return unless Lifecycle.matches?(fresh, id, dispatch) && Lifecycle.state(fresh) == "leasing"
          retries = fresh["events"].count { |event| event["state"] == "retrying" && event["delivery"] == "reserved" }
          if retries >= Lifecycle::MAX_BUSY_RETRIES
            Lifecycle.append!(asset, fresh, "dead_letter", dispatch: dispatch, code: "CPU_SLOT_BUSY", retry_allowed: true)
          else
            next_attempt = Lifecycle.append!(asset, fresh, "retrying", dispatch: SecureRandom.uuid,
              expires: Lifecycle::QUEUE_TTL, code: "CPU_SLOT_BUSY", delivery: "reserved")
          end
        end
        ActiveRecord.after_all_transactions_commit { submit!(asset, next_attempt, delay: 30.seconds) } if next_attempt
      end

      def self.retry_permitted?(asset, actor)
        latest = Lifecycle.current(asset)
        return false unless dispatch_enabled? && route?(asset) && asset.status == "failed"
        return false if latest && !Lifecycle.event(latest)["retry_allowed"]
        authorize!(asset, { "id" => SecureRandom.uuid, "actor_id" => actor.id,
          "site_id" => asset.site_id, "owner_id" => asset.owner_id, "blob_id" => asset.file.blob.id, "events" => [] }, phase: "enqueue")
        true
      rescue ::Gatekeeper::AuthorizationDenied
        false
      end

      def self.verify_artifacts!(asset, attempt, probe)
        evidence = asset.metadata.fetch("cloud_ingest_evidence")
        source = evidence.fetch("source")
        raise Blocked, "SOURCE_RECEIPT_INVALID" unless source["blob_id"] == attempt["blob_id"] &&
          source["bytes"] == asset.file.blob.byte_size && source["bytes"].positive? && source["sha256"].match?(/\A[a-f0-9]{64}\z/)
        artifacts = evidence.fetch("artifacts")
        expected = { "proxy" => asset.proxy }
        expected["thumbnail"] = asset.thumbnail unless asset.kind == "audio"
        expected.each do |kind, attachment|
          item = artifacts.fetch(kind)
          raise Blocked, "ARTIFACT_RECEIPT_INVALID" unless attachment.attached? && item["blob_id"] == attachment.blob.id &&
            attachment.blob.service_name == "studio_minio" && item["bytes"] == attachment.blob.byte_size &&
            item["bytes"].positive? && item["sha256"].match?(/\A[a-f0-9]{64}\z/)
        end
        receipt = { "source" => source, "artifacts" => artifacts, "provider_probe" => probe }
        if asset.kind == "audio"
          sample = evidence.fetch("decoded_audio_sample")
          raise Blocked, "AUDIO_RECEIPT_INVALID" unless sample["bytes"].positive? && sample["bytes"].even? &&
            sample["sha256"].match?(/\A[a-f0-9]{64}\z/)
          receipt["decoded_audio_sample"] = sample
        end
        receipt
      end
    end
  end
end
