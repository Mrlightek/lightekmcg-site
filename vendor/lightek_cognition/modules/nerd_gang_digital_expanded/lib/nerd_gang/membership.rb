# frozen_string_literal: true

require "json"
require "digest"
require "securerandom"

module NerdGang
  # Unified voluntary membership for human members and authorized Lightek computing/server instances.
  # No separate organizational engine for machines. Lawful, non-coercive, owner-governed.
  class MembershipRegistry
    VALID_ROLES = %i[member mentor team_lead division_lead chapter_lead council_steward].freeze
    VALID_PRIVACY_LEVELS = %i[private peers_only organization public_opportunities].freeze
    VALID_ENTITY_KINDS = %i[human server_instance].freeze

    attr_reader :members, :mentorships, :governance_log, :revoked_permissions, :terminated_workloads

    def initialize(persistence_hook: nil, authorization_hook: nil)
      @persistence_hook = persistence_hook
      @authorization_hook = authorization_hook
      @members = {}
      @mentorships = []
      @governance_log = []
      @revoked_permissions = {}
      @terminated_workloads = []
    end

    def register_member(
      member_id:,
      name:,
      chapter_id:,
      entity_kind: :human,
      specialties: [],
      skills: {},
      objectives: [],
      privacy: {},
      voluntary_consent: false,
      ethical_pledge_accepted: false,
      # Machine/server identity & ownership fields
      crypto_identity_key: nil,
      crypto_signature: nil,
      owner_id: nil,
      authorization_boundary: {},
      hardware_resources: {},
      delegated_responsibilities: []
    )
      raise SecurityError, "Membership must be strictly voluntary or owner-authorized" unless voluntary_consent == true
      raise SecurityError, "Lawful and ethical conduct pledge is mandatory" unless ethical_pledge_accepted == true

      kind = entity_kind.to_sym
      raise ArgumentError, "Unsupported entity_kind: #{kind}" unless VALID_ENTITY_KINDS.include?(kind)

      id = member_id.to_s.strip
      raise ArgumentError, "member_id is required" if id.empty?
      raise ArgumentError, "Member #{id} already exists" if @members.key?(id)

      crypto_verified = false
      if kind == :server_instance
        raise SecurityError, "Server instance requires owner_id" if owner_id.to_s.strip.empty?
        raise SecurityError, "Server instance requires cryptographic identity key and signature" if crypto_identity_key.to_s.strip.empty? || crypto_signature.to_s.strip.empty?

        expected_sig = Digest::SHA256.hexdigest("#{id}:#{owner_id}:#{crypto_identity_key}")
        raise SecurityError, "Cryptographic identity verification failed for #{id}" unless crypto_signature.to_s == expected_sig
        crypto_verified = true
      end

      normalized_skills = {}
      Array(skills).each do |k, v|
        normalized_skills[k.to_sym] = Integer(v).clamp(1, 5)
      end

      default_privacy = {
        profile: :organization,
        skills: :organization,
        accomplishments: :organization,
        open_to_paid_work: (kind == :human)
      }.merge(privacy.transform_keys(&:to_sym))

      validate_privacy!(default_privacy)

      auth_bounds = {
        allowed_chapters: Array(authorization_boundary[:allowed_chapters] || [chapter_id]).map(&:to_s),
        allowed_scopes: Array(authorization_boundary[:allowed_scopes] || [:standard_workload]).map(&:to_sym),
        max_cpu_share: Float(authorization_boundary[:max_cpu_share] || 0.75),
        max_memory_mb: Integer(authorization_boundary[:max_memory_mb] || 2048),
        can_create_chapters: authorization_boundary[:can_create_chapters] == true,
        can_spend_money: false,
        can_escalate_privileges: false,
        can_replicate_externally: false
      }

      # Enforce strict non-escalation & non-spending boundaries
      raise SecurityError, "Instances cannot spend money, escalate privileges, or replicate externally" if auth_bounds[:can_spend_money] || auth_bounds[:can_escalate_privileges] || auth_bounds[:can_replicate_externally]

      hw = kind == :server_instance ? normalize_hardware(hardware_resources) : {}

      record = {
        member_id: id,
        name: name.to_s,
        entity_kind: kind,
        chapter_id: chapter_id.to_s,
        chapters: [chapter_id.to_s].reject(&:empty?).uniq,
        status: :active,
        role: :member,
        specialties: Array(specialties).map(&:to_sym).uniq,
        skills: normalized_skills,
        verified_accomplishments: [],
        persistent_knowledge_ids: [],
        objectives: Array(objectives).map(&:to_s),
        mentors: [],
        mentees: [],
        contributions_count: 0,
        reliability_score: 1.0,
        accuracy_score: 1.0,
        resource_efficiency_score: 1.0,
        ethical_standing: :good,
        privacy: default_privacy,
        crypto_identity: kind == :server_instance ? {
          fingerprint: Digest::SHA256.hexdigest(crypto_identity_key.to_s)[0, 16],
          verified: crypto_verified
        } : nil,
        owner_id: owner_id&.to_s,
        authorization_boundary: auth_bounds,
        hardware_resources: hw,
        delegated_responsibilities: Array(delegated_responsibilities).map(&:to_s),
        joined_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
        departed_at: nil
      }

      @members[id] = record
      persist(:member_registered, record)
      record
    end

    def self.sign_server_identity(member_id:, owner_id:, crypto_identity_key:)
      Digest::SHA256.hexdigest("#{member_id}:#{owner_id}:#{crypto_identity_key}")
    end

    def verify_server_authorization(member_id:, action:, chapter_id: nil, approved_by_owner: false)
      m = fetch_active_member!(member_id)
      act = action.to_sym

      return false if @revoked_permissions.fetch(m[:member_id], []).include?(act.to_s)
      return false if %i[spend_money escalate_privileges replicate_outside_approved_env access_other_server_private acquire_unapproved_infra].include?(act)

      if act == :create_chapter && m[:entity_kind] == :server_instance
        return false unless m[:authorization_boundary][:can_create_chapters] == true && approved_by_owner == true
      end

      if chapter_id && m[:entity_kind] == :server_instance
        allowed = m[:authorization_boundary][:allowed_chapters]
        return false unless allowed.empty? || allowed.include?(chapter_id.to_s)
      end

      if @authorization_hook.respond_to?(:call)
        return @authorization_hook.call(member_id: m[:member_id], action: act, chapter_id: chapter_id) == true
      end

      true
    end

    def record_performance_metrics(member_id:, accuracy: nil, reliability: nil, resource_efficiency: nil)
      m = fetch_active_member!(member_id)
      m[:accuracy_score] = Float(accuracy).clamp(0.0, 1.0).round(4) if accuracy
      m[:reliability_score] = Float(reliability).clamp(0.0, 1.0).round(4) if reliability
      m[:resource_efficiency_score] = Float(resource_efficiency).clamp(0.0, 1.0).round(4) if resource_efficiency
      persist(:performance_updated, {
        member_id: m[:member_id],
        accuracy_score: m[:accuracy_score],
        reliability_score: m[:reliability_score],
        resource_efficiency_score: m[:resource_efficiency_score]
      })
      m
    end

    def update_privacy(member_id:, privacy_updates:)
      m = fetch_active_member!(member_id)
      merged = m[:privacy].merge(privacy_updates.transform_keys(&:to_sym))
      validate_privacy!(merged)
      m[:privacy] = merged
      persist(:privacy_updated, { member_id: m[:member_id], privacy: merged })
      merged
    end

    def view_member_profile(member_id:, viewer_scope: :peers_only)
      m = @members[member_id.to_s]
      return nil unless m

      scope = viewer_scope.to_sym
      allowed = lambda do |setting|
        case setting
        when :private then scope == :self
        when :peers_only then %i[self peers_only organization].include?(scope)
        when :organization then %i[self organization].include?(scope)
        when :public_opportunities then true
        else false
        end
      end

      {
        member_id: m[:member_id],
        entity_kind: m[:entity_kind],
        name: allowed.call(m[:privacy][:profile]) ? m[:name] : "[Private Member]",
        chapter_id: m[:chapter_id],
        chapters: m[:chapters],
        status: m[:status],
        role: m[:role],
        specialties: allowed.call(m[:privacy][:skills]) ? m[:specialties] : [],
        skills: allowed.call(m[:privacy][:skills]) ? m[:skills] : {},
        verified_accomplishments: allowed.call(m[:privacy][:accomplishments]) ? m[:verified_accomplishments] : [],
        hardware_resources: allowed.call(m[:privacy][:skills]) ? m[:hardware_resources] : {},
        open_to_paid_work: m[:privacy][:open_to_paid_work] == true
      }
    end

    def record_verified_accomplishment(member_id:, title:, domain:, skill_awarded: nil, new_level: nil, verified_by:, knowledge_id: nil)
      m = fetch_active_member!(member_id)
      raise ArgumentError, "verified_by is required" if verified_by.to_s.strip.empty?

      acc = {
        accomplishment_id: "acc_#{SecureRandom.hex(5)}",
        title: title.to_s,
        domain: domain.to_sym,
        verified_by: verified_by.to_s,
        verified_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
      }
      m[:verified_accomplishments] << acc
      m[:contributions_count] += 1
      m[:persistent_knowledge_ids] << knowledge_id.to_s if knowledge_id && !m[:persistent_knowledge_ids].include?(knowledge_id.to_s)

      if skill_awarded && new_level
        lvl = Integer(new_level).clamp(1, 5)
        curr = m[:skills][skill_awarded.to_sym] || 0
        m[:skills][skill_awarded.to_sym] = [curr, lvl].max
      end

      persist(:accomplishment_verified, { member_id: m[:member_id], accomplishment: acc })
      acc
    end

    def establish_mentorship(mentor_id:, mentee_id:, focus_area:, mentor_consent: true, mentee_consent: true)
      raise SecurityError, "Mentorship requires mutual voluntary consent" unless mentor_consent == true && mentee_consent == true
      mentor = fetch_active_member!(mentor_id)
      mentee = fetch_active_member!(mentee_id)
      raise ArgumentError, "Member cannot mentor self" if mentor[:member_id] == mentee[:member_id]

      pair = {
        mentorship_id: "ment_#{SecureRandom.hex(5)}",
        mentor_id: mentor[:member_id],
        mentee_id: mentee[:member_id],
        focus_area: focus_area.to_sym,
        status: :active,
        started_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
      }
      @mentorships << pair
      mentor[:mentees] << mentee[:member_id] unless mentor[:mentees].include?(mentee[:member_id])
      mentee[:mentors] << mentor[:member_id] unless mentee[:mentors].include?(mentor[:member_id])
      persist(:mentorship_established, pair)
      pair
    end

    # Merit advancement for both humans and server instances:
    # measured by verified accomplishments, accuracy, reliability, resource efficiency,
    # and reusable knowledge—never raw compute capacity alone.
    def evaluate_merit_advancement(member_id:, target_role:)
      m = fetch_active_member!(member_id)
      role = target_role.to_sym
      raise ArgumentError, "Unsupported role: #{role}" unless VALID_ROLES.include?(role)

      acc_count = m[:verified_accomplishments].length
      reusable_count = m[:persistent_knowledge_ids].length
      mentees_count = m[:mentees].length
      ethical_ok = m[:ethical_standing] == :good
      reliable_ok = m[:reliability_score] >= 0.85
      accurate_ok = m[:accuracy_score] >= 0.85
      efficient_ok = m[:resource_efficiency_score] >= 0.70
      effective_evidence = acc_count + reusable_count

      qualified = case role
                  when :member
                    true
                  when :mentor
                    ethical_ok && reliable_ok && accurate_ok && efficient_ok && effective_evidence >= 2 && m[:skills].values.any? { |v| v >= 3 }
                  when :team_lead
                    ethical_ok && reliable_ok && accurate_ok && efficient_ok && effective_evidence >= 2
                  when :division_lead, :chapter_lead
                    ethical_ok && reliable_ok && accurate_ok && efficient_ok && effective_evidence >= 3 && (m[:entity_kind] == :server_instance || mentees_count >= 1)
                  when :council_steward
                    ethical_ok && reliable_ok && accurate_ok && efficient_ok && effective_evidence >= 4 && (m[:entity_kind] == :server_instance || mentees_count >= 2)
                  end

      {
        member_id: m[:member_id],
        entity_kind: m[:entity_kind],
        current_role: m[:role],
        target_role: role,
        qualified: qualified,
        evidence: {
          verified_accomplishments: acc_count,
          reusable_knowledge_items: reusable_count,
          mentees_supported: mentees_count,
          accuracy_score: m[:accuracy_score],
          reliability_score: m[:reliability_score],
          resource_efficiency_score: m[:resource_efficiency_score],
          ethical_standing: m[:ethical_standing]
        }
      }
    end

    def promote_by_merit!(member_id:, target_role:, approved_by_governance:)
      raise SecurityError, "Governance accountability approval required" unless approved_by_governance == true
      eval_res = evaluate_merit_advancement(member_id: member_id, target_role: target_role)
      raise SecurityError, "Member does not meet merit criteria for #{target_role}" unless eval_res[:qualified]

      m = fetch_active_member!(member_id)
      prev = m[:role]
      m[:role] = target_role.to_sym
      entry = {
        event: :merit_promotion,
        member_id: m[:member_id],
        from_role: prev,
        to_role: m[:role],
        evidence: eval_res[:evidence],
        timestamp: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
      }
      @governance_log << entry
      persist(:merit_promotion, entry)
      entry
    end

    # Owner governance controls: suspend membership, revoke permissions, terminate workloads
    def suspend_member!(member_id:, owner_or_governance_id:, reason:)
      raise ArgumentError, "owner_or_governance_id is required" if owner_or_governance_id.to_s.strip.empty?
      m = @members.fetch(member_id.to_s)
      m[:status] = :suspended
      m[:delegated_responsibilities] = []
      evt = {
        event: :member_suspended,
        member_id: m[:member_id],
        by: owner_or_governance_id.to_s,
        reason: reason.to_s,
        at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
      }
      @governance_log << evt
      persist(:member_suspended, evt)
      evt
    end

    def revoke_permission!(member_id:, permission:, owner_id:, reason:)
      raise ArgumentError, "owner_id is required" if owner_id.to_s.strip.empty?
      m = @members.fetch(member_id.to_s)
      perm = permission.to_s
      list = (@revoked_permissions[m[:member_id]] ||= [])
      list << perm unless list.include?(perm)
      m[:authorization_boundary].delete(perm.to_sym)
      evt = {
        event: :permission_revoked,
        member_id: m[:member_id],
        permission: perm,
        by: owner_id.to_s,
        reason: reason.to_s,
        at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
      }
      @governance_log << evt
      persist(:permission_revoked, evt)
      evt
    end

    def terminate_workload!(member_id:, workload_id:, owner_id:, reason:)
      raise ArgumentError, "owner_id is required" if owner_id.to_s.strip.empty?
      rec = {
        termination_id: "term_#{SecureRandom.hex(5)}",
        member_id: member_id.to_s,
        workload_id: workload_id.to_s,
        by: owner_id.to_s,
        reason: reason.to_s,
        terminated_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
      }
      @terminated_workloads << rec
      persist(:workload_terminated, rec)
      rec
    end

    def depart_voluntarily(member_id:, reason: "voluntary_exit", retain_consented_knowledge: true)
      m = fetch_active_member!(member_id)
      m[:status] = :departed
      m[:departed_at] = Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
      m[:privacy][:open_to_paid_work] = false

      @mentorships.each do |ment|
        if ment[:mentor_id] == m[:member_id] || ment[:mentee_id] == m[:member_id]
          ment[:status] = :concluded_voluntary_departure
        end
      end

      summary = {
        member_id: m[:member_id],
        status: :departed,
        penalty_assessed: 0,
        standing_preserved: :good_voluntary_alumni,
        retain_consented_knowledge: retain_consented_knowledge == true,
        reason: reason.to_s,
        departed_at: m[:departed_at]
      }
      persist(:voluntary_departure, summary)
      summary
    end

    def active_members
      @members.values.select { |m| m[:status] == :active }
    end

    def fetch_active_member!(member_id)
      m = @members[member_id.to_s]
      raise KeyError, "Unknown member: #{member_id}" unless m
      raise SecurityError, "Member #{member_id} is not active (status=#{m[:status]})" unless m[:status] == :active
      m
    end

    def restore_member_record!(rec)
      sym = deep_symbolize(rec)
      @members[sym[:member_id].to_s] = sym
      sym
    end

    private

    def normalize_hardware(hw)
      h = hw.is_a?(Hash) ? hw.transform_keys(&:to_sym) : {}
      {
        cpu_cores: Integer(h[:cpu_cores] || 2),
        architecture: (h[:architecture] || :x86_64).to_sym,
        memory_mb: Integer(h[:memory_mb] || 2048),
        storage_gb: Integer(h[:storage_gb] || 40),
        network_mbps: Integer(h[:network_mbps] || 100)
      }
    end

    def validate_privacy!(priv)
      %i[profile skills accomplishments].each do |field|
        val = priv[field]&.to_sym
        raise ArgumentError, "Invalid privacy level for #{field}: #{val}" unless VALID_PRIVACY_LEVELS.include?(val)
      end
    end

    def persist(event_type, payload)
      @persistence_hook.call(event_type, payload) if @persistence_hook.respond_to?(:call)
    end

    def deep_symbolize(obj)
      case obj
      when Hash
        obj.each_with_object({}) { |(k, v), acc| acc[k.to_sym] = deep_symbolize(v) }
      when Array
        obj.map { |v| deep_symbolize(v) }
      else
        obj
      end
    end
  end
end
