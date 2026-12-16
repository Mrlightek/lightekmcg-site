# frozen_string_literal: true

module NevaehKnowledge
  module Exchange
    APPROVAL_TTL = 24.hours

    module_function

    def create_network!(actor:)
      Engine.steward!(actor)
      id = SecureRandom.uuid
      key = Engine.generate_key
      network = Network.create!(key: id, signing_box: seal_key(key, id))
      [ network, key.public_to_pem ]
    end

    def seal_key(key, id)
      LightekIdentity::Sealed.pack({ "pem" => key.private_to_pem }, context: "nevaeh-knowledge-network:#{id}")
    end

    def enroll!(actor:, network:, user:, client_key:, public_key:)
      Engine.steward!(actor)
      Engine.active!(user)
      raise ArgumentError, "Invalid client identity" unless Engine::UUID.match?(client_key.to_s)

      network.with_lock do
        raise ArgumentError, "Network membership is full" if Member.where(network_id: network.id).count >= 128

        Member.create!(network_id: network.id, user_id: user.id, client_key: client_key,
          public_key: Engine.descriptor(public_key).fetch("key"))
      end
    end

    def revoke!(actor:, member:)
      Engine.steward!(actor)
      Network.find(member.network_id).with_lock { member.reload.update!(revoked: true) }
    end

    def approve!(actor:, member:, digest:)
      Engine.steward!(actor)
      raise ArgumentError, "Invalid contribution digest" unless Engine::HEX.match?(digest.to_s)

      Network.find(member.network_id).with_lock do
        authorized!(member.reload, User.find(member.user_id))
        raise CanCan::AccessDenied, "Review requires a separate steward" if member.user_id == actor.id

        row = Contribution.find_or_initialize_by(member_id: member.id, digest: digest)
        if row.new_record?
          row.update!(status: "approved", reviewer_id: actor.id, approved_at: Time.current)
        elsif !%w[approved queued].include?(row.status)
          raise ArgumentError, "This contribution has already been decided"
        end
        row
      end
    end

    def authorized!(member, actor)
      Engine.active!(actor)
      raise CanCan::AccessDenied unless member.user_id == actor.id && !member.revoked?
    end

    def member_for!(actor, client_key)
      Engine.active!(actor)
      member = Member.find_by!(user_id: actor.id, client_key: client_key)
      authorized!(member, actor)
      member
    end

    def submit!(actor:, member:, envelope:)
      authorized!(member, actor)
      raise ArgumentError, "The envelope is too large" if JSON.generate(envelope).bytesize > Engine::MAX_BYTES

      digest = LI::Canon.digest(envelope)
      enqueue = false
      row = Network.find(member.network_id).with_lock do
        authorized!(member.reload, actor.reload)
        existing = Contribution.find_by(member_id: member.id, digest: digest)
        next existing if existing && existing.status != "approved"

        failure = rejection(member, envelope)
        failure ||= "unauthorized" unless existing && approval_live?(existing)
        if failure
          record = existing || Contribution.new(member_id: member.id, digest: digest)
          record.update!(status: "rejected", receipt: { "status" => "rejected", "classes" => [ failure ] })
          next record
        end

        existing.update!(status: "queued", envelope: envelope, queued_at: Time.current)
        enqueue = true
        existing
      end
      NevaehKnowledgeContributionJob.perform_later(row.id) if enqueue
      row
    end

    def rejection(member, envelope)
      return "invalid" unless envelope.is_a?(Hash) && envelope.keys.sort == %w[capsule counter id signature tenant]
      return "unauthorized" unless envelope["tenant"] == member.client_key
      return "invalid" unless envelope["counter"].is_a?(Integer) && envelope["counter"].between?(1, 9_007_199_254_740_991)
      return "unauthorized" unless envelope["signature"].is_a?(String) && envelope["signature"].match?(/\A[0-9a-f]{128}\z/)

      data = envelope["capsule"]
      message = LI::Central.envelope_message(member.client_key, envelope["counter"], data)
      verifier = LI::Crypto::Verifier.new(Engine.descriptor(member.public_key))
      return "unauthorized" unless verifier.verify?(message, envelope["signature"])

      LI::Schema.check!(data)
      return "invalid" unless LI::Capsule.from(data).id == envelope["id"]
      return "unauthorized" unless data["sharing"] == { "visibility" => "shareable", "scope" => "central",
        "authorized_by" => "steward", "classification" => "generic" }

      return "confidential" unless LI::Privacy::Scanner.new.scan(data).empty?
      return "confidential" if data["provenance"] || data["summary"].present? || data["tags"].present?
      return "invalid" unless data.fetch("dependencies", []).empty?
      return "invalid" unless data.fetch("evidence", {}).keys.difference(%w[vectors corrections]).empty?

      nil
    rescue LI::UnsafeKnowledge
      "malicious"
    rescue LI::InvalidKnowledge, ArgumentError, TypeError
      "invalid"
    end

    def process!(id)
      row = Contribution.find(id)
      member = Member.find(row.member_id)
      network = Network.find(member.network_id)
      network.with_lock do
        row.reload
        next row unless row.status == "queued"

        member.reload
        blocked = member.revoked? || !LightekPeople::LifecycleAccess.active?(User.find(member.user_id)) || !approval_live?(row)
        failure = blocked ? "unauthorized" : rejection(member, row.envelope)
        if failure
          row.update!(status: "rejected", envelope: {}, receipt: { "status" => "rejected", "classes" => [ failure ] })
          next row
        end

        engine = Central.new(network)
        result = engine.submit_checked(row.envelope)
        engine.persist!
        # Retain the approval, signature and generic content digest in the
        # receipt. The immutable release log retains the published versions.
        evidence = { "status" => result.status.to_s, "classes" => result.classes.map(&:to_s), "capsule_id" => result.id,
          "trust" => result.trust, "sequence" => result.seq, "signature" => row.envelope.fetch("signature"),
          "counter" => row.envelope.fetch("counter") }.compact
        row.update!(status: result.status.to_s, envelope: {}, receipt: evidence)
        row
      end
    end

    def withdraw!(actor:, member:, digest:)
      Network.find(member.network_id).with_lock do
        row = Contribution.find_by!(member_id: member.id, digest: digest)
        unless actor&.id == row.reviewer_id
          authorized!(member.reload, actor)
        else
          Engine.steward!(actor)
        end
        raise ArgumentError, "Contribution already decided" unless %w[approved queued].include?(row.status)

        row.update!(status: "withdrawn", envelope: {}, receipt: { "status" => "withdrawn" })
      end
    end

    def approval_live?(row)
      reviewer = User.find_by(id: row.reviewer_id)
      row.approved_at && row.approved_at >= APPROVAL_TTL.ago &&
        reviewer&.role == "super_admin" && LightekPeople::LifecycleAccess.active?(reviewer)
    end

    def rollback!(actor:, network:, lineage:, request_key:, to: nil)
      Engine.steward!(actor)
      raise ArgumentError, "A rollback request UUID is required" unless Engine::UUID.match?(request_key.to_s)

      network.with_lock do
        engine = Central.new(network)
        entry = engine.rollback_checked(lineage, to, request_key)
        engine.persist!
        entry
      end
    end
  end
end
