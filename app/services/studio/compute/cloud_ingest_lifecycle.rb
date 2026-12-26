# frozen_string_literal: true

require "securerandom"
require "time"

module Studio
  module Compute
    # Server-owned, append-only attempt events in the existing StudioAsset
    # metadata JSONB. No new table, endpoint, or Sidekiq state inference.
    class CloudIngestLifecycle
      KEY = "cloud_ingest_attempts"
      QUEUE_TTL = 1.hour
      LEASE_TTL = 30.minutes
      MAX_ATTEMPTS = 10
      MAX_BUSY_RETRIES = 3
      ACTIVE = %w[queued leasing running retrying].freeze
      TERMINAL = %w[dead_letter succeeded].freeze
      TRANSITIONS = {
        "queued" => %w[queued leasing dead_letter],
        "leasing" => %w[running retrying dead_letter],
        "running" => %w[succeeded dead_letter],
        "retrying" => %w[retrying leasing dead_letter]
      }.freeze

      def self.history(asset) = Array(asset.metadata[KEY]).deep_dup
      def self.current(asset) = history(asset).last
      def self.event(attempt) = attempt&.fetch("events")&.last
      def self.state(attempt) = event(attempt)&.fetch("state")
      def self.expired?(attempt) = event(attempt)&.fetch("expires_at", nil).present? && Time.iso8601(event(attempt).fetch("expires_at")) <= Time.current

      def self.reserve!(asset, actor:, retry_failed: false)
        attempt = nil
        asset.with_lock do
          list = history(asset)
          previous = list.last
          return if asset.status == "ready" || ACTIVE.include?(state(previous))
          if previous
            return unless retry_failed && state(previous) == "dead_letter"
            raise CloudIngest::Blocked, "Uncertain attempt requires operator reconciliation" unless event(previous)["retry_allowed"]
          elsif retry_failed && asset.status != "failed"
            raise CloudIngest::Blocked, "Only failed imports can be retried"
          end
          raise CloudIngest::Blocked, "Attempt history limit reached; contact operator" if list.size >= MAX_ATTEMPTS
          attempt = {
            "id" => SecureRandom.uuid, "actor_id" => actor.id, "site_id" => asset.site_id,
            "owner_id" => asset.owner_id, "blob_id" => asset.file.blob.id, "events" => []
          }
          CloudIngest.authorize!(asset, attempt, phase: "enqueue")
          attempt["events"] << new_event("queued", dispatch: SecureRandom.uuid, expires: QUEUE_TTL, delivery: "reserved")
          asset.update!(metadata: asset.metadata.merge(KEY => list + [ attempt ]), status: "uploaded", error_message: nil)
        end
        attempt
      end

      # Call only while holding the asset row lock. Every change appends an
      # event; old attempts and their receipts are never rewritten or pruned.
      def self.append!(asset, attempt, state, **details)
        list = history(asset)
        latest = list.last
        return unless latest && latest["id"] == attempt["id"]
        raise CloudIngest::Blocked, "Invalid ingest transition" unless TRANSITIONS.fetch(self.state(latest), []).include?(state)
        if state == "succeeded"
          receipt = details[:receipt]
          raise CloudIngest::Blocked, "Verified artifact receipt required" unless receipt.is_a?(Hash) &&
            receipt["source"].is_a?(Hash) && receipt["artifacts"].is_a?(Hash) && receipt["provider_probe"].is_a?(Hash)
        end
        unless state == "retrying" && self.state(latest) == "leasing"
          raise CloudIngest::Blocked, "Stale dispatch" unless details[:dispatch] == event(latest)["dispatch_id"]
        end
        latest["events"] << new_event(state, **details)
        status = { "queued" => "uploaded", "retrying" => "uploaded", "leasing" => "processing",
                   "running" => "processing", "dead_letter" => "failed", "succeeded" => "ready" }.fetch(state)
        asset.update!(metadata: asset.metadata.merge(KEY => list), status: status,
          error_message: state == "dead_letter" ? details.fetch(:code) : nil)
        latest
      end

      def self.new_event(state, dispatch:, expires: nil, **details)
        { "state" => state, "at" => Time.current.iso8601(6), "dispatch_id" => dispatch,
          "expires_at" => expires && (Time.current + expires).iso8601(6) }.merge(details.stringify_keys).compact
      end

      def self.matches?(attempt, id, dispatch)
        attempt && attempt["id"] == id && event(attempt)["dispatch_id"] == dispatch
      end

      def self.claim!(asset, id, dispatch)
        asset.with_lock do
          attempt = current(asset)
          return unless matches?(attempt, id, dispatch) && %w[queued retrying].include?(state(attempt))
          if expired?(attempt)
            append!(asset, attempt, "dead_letter", dispatch: dispatch, code: "QUEUE_ADMISSION_EXPIRED", retry_allowed: true)
            next
          end
          append!(asset, attempt, "leasing", dispatch: dispatch, expires: LEASE_TTL)
        end
      end

      def self.snapshot(asset)
        attempt = current(asset)
        return { state: nil, blocker: asset.error_message == "CLOUD_DISPATCH_BLOCKED" ? "CLOUD_DISPATCH_BLOCKED" : "NO_VERIFIED_QUEUE_ATTEMPT", retry_allowed: false } unless attempt
        latest = event(attempt)
        { state: latest["state"], attempt_id: attempt["id"], updated_at: latest["at"],
          delivery: latest["delivery"], blocker: latest["code"], retry_allowed: latest["retry_allowed"] == true,
          receipt: latest["receipt"] }
      end

      def self.reconcile!
        StudioAsset.where("metadata #>> '{cloud_ingest_attempts,-1,events,-1,state}' IN (?)", ACTIVE).select(:id).find_each do |row|
          StudioAsset.transaction do
            # A slow provider still holding its row lock cannot be superseded.
            asset = StudioAsset.lock("FOR UPDATE SKIP LOCKED").find_by(id: row.id)
            next unless asset
            attempt = current(asset)
            next unless ACTIVE.include?(state(attempt)) && expired?(attempt)
            safe = %w[queued retrying].include?(state(attempt))
            append!(asset, attempt, "dead_letter", dispatch: event(attempt)["dispatch_id"],
              code: safe ? "QUEUE_ADMISSION_EXPIRED" : "WORKER_LEASE_UNCERTAIN", retry_allowed: safe)
          end
        end
      end
    end
  end
end
