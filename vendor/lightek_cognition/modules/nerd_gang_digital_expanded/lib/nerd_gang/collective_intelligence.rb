# frozen_string_literal: true

require "digest"
require "securerandom"
require_relative "membership"
require_relative "organization"

module NerdGang
  class CollectiveIntelligence
    attr_reader :knowledge_repository, :reusable_solutions, :ecosystem_events, :avoided_computations

    def initialize(
      membership:,
      organization:,
      lightek_intelligence_hook: nil,
      scientific_intelligence_hook: nil,
      financial_intelligence_hook: nil,
      dymond_bank_hook: nil,
      commerce_hook: nil,
      university_hook: nil,
      persistence_hook: nil,
      persistence_load_hook: nil
    )
      @membership = membership
      @organization = organization
      @hooks = {
        lightek_intelligence: lightek_intelligence_hook,
        scientific_intelligence: scientific_intelligence_hook,
        financial_intelligence: financial_intelligence_hook,
        dymond_bank: dymond_bank_hook,
        commerce: commerce_hook,
        university: university_hook,
        persistence: persistence_hook
      }
      @persistence_load_hook = persistence_load_hook
      @knowledge_repository = {}
      @reusable_solutions = {}
      @ecosystem_events = []
      @avoided_computations = 0
    end

    def contribute_validated_knowledge(
      contributor_id:,
      domain:,
      topic:,
      summary:,
      artifacts: [],
      solution_key: nil,
      solution_data: nil,
      verified: false,
      voluntary: true
    )
      raise SecurityError, "Knowledge contribution must be voluntary or owner-authorized" unless voluntary == true
      raise SecurityError, "Only validated knowledge can be published to collective reuse" unless verified == true
      member = @membership.fetch_active_member!(contributor_id)

      kid = "ngk_#{Digest::SHA256.hexdigest("#{domain}:#{topic}:#{summary}")[0, 12]}"
      entry = {
        knowledge_id: kid,
        contributor_id: contributor_id.to_s,
        contributor_kind: member[:entity_kind],
        domain: domain.to_sym,
        topic: topic.to_s,
        summary: summary.to_s,
        artifacts: Array(artifacts),
        solution_key: solution_key&.to_s,
        verified: true,
        contributed_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
      }
      @knowledge_repository[kid] = entry
      member[:persistent_knowledge_ids] << kid unless member[:persistent_knowledge_ids].include?(kid)

      if solution_key && !solution_data.nil?
        @reusable_solutions[solution_key.to_s] = {
          solution_key: solution_key.to_s,
          knowledge_id: kid,
          domain: domain.to_sym,
          data: solution_data,
          cached_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
        }
      end

      dispatch(:lightek_intelligence, :knowledge_contributed, entry)
      dispatch(:persistence, :knowledge_persisted, { knowledge: entry, solution: solution_key ? @reusable_solutions[solution_key.to_s] : nil })
      entry
    end

    def retrieve_reusable_solution(solution_key)
      sol = @reusable_solutions[solution_key.to_s]
      @avoided_computations += 1 if sol
      sol
    end

    def restore_from_persistence!
      return unless @persistence_load_hook.respond_to?(:call)
      loaded = @persistence_load_hook.call
      return unless loaded.is_a?(Hash)

      Array(loaded[:members]).each do |m|
        @membership.restore_member_record!(m)
      end
      Array(loaded[:chapters]).each do |c|
        sc = deep_symbolize(c)
        @organization.chapters[sc[:chapter_id].to_s] = sc
      end
      Array(loaded[:knowledge]).each do |k|
        sk = deep_symbolize(k)
        @knowledge_repository[sk[:knowledge_id].to_s] = sk
      end
      Array(loaded[:solutions]).each do |s|
        ss = deep_symbolize(s)
        @reusable_solutions[ss[:solution_key].to_s] = ss
      end
      true
    end

    def who_possesses_knowledge(skill_or_topic, min_level: 2)
      key = skill_or_topic.to_sym
      term = skill_or_topic.to_s.downcase

      by_skill = @membership.active_members.select do |m|
        (m[:skills][key] || 0) >= Integer(min_level) || m[:specialties].include?(key)
      end.map { |m| m[:member_id] }

      by_contrib = @knowledge_repository.values.select do |k|
        k[:domain] == key || k[:topic].downcase.include?(term) || k[:summary].downcase.include?(term)
      end.map { |k| k[:contributor_id] }

      (by_skill + by_contrib).uniq
    end

    def who_can_solve_problem(required_skills:, min_level: 2)
      reqs = Array(required_skills).map(&:to_sym)
      @membership.active_members.map do |m|
        matched = reqs.select { |s| (m[:skills][s] || 0) >= Integer(min_level) }
        {
          member_id: m[:member_id],
          entity_kind: m[:entity_kind],
          matched_skills: matched,
          coverage_ratio: reqs.empty? ? 1.0 : (matched.length.to_f / reqs.length).round(4)
        }
      end.select { |r| r[:coverage_ratio] > 0.0 }.sort_by { |r| -r[:coverage_ratio] }
    end

    def find_complementary_members(required_skills:, min_level: 2)
      reqs = Array(required_skills).map(&:to_sym)
      actives = @membership.active_members
      pairs = []

      actives.combination(2) do |a, b|
        a_skills = reqs.select { |s| (a[:skills][s] || 0) >= Integer(min_level) }
        b_skills = reqs.select { |s| (b[:skills][s] || 0) >= Integer(min_level) }
        union = (a_skills + b_skills).uniq
        next unless union.length == reqs.length
        next if a_skills.length == reqs.length && b_skills.empty?

        pairs << {
          members: [a[:member_id], b[:member_id]],
          entity_kinds: [a[:entity_kind], b[:entity_kind]],
          combined_coverage: union,
          complementary_gain: (union - a_skills).length + (union - b_skills).length
        }
      end

      pairs.sort_by { |p| -p[:complementary_gain] }
    end

    def available_resources(resource_type: nil)
      @organization.available_resources(resource_type: resource_type)
    end

    def identify_skill_gaps(target_skills:, min_competent_members: 2, min_level: 3)
      Array(target_skills).map(&:to_sym).filter_map do |skill|
        holders = @membership.active_members.select { |m| (m[:skills][skill] || 0) >= Integer(min_level) }.map { |m| m[:member_id] }
        if holders.length < Integer(min_competent_members)
          {
            skill: skill,
            competent_member_count: holders.length,
            required_minimum: Integer(min_competent_members),
            deficit: Integer(min_competent_members) - holders.length,
            current_holders: holders
          }
        end
      end
    end

    def members_needing_education(target_level: 3)
      @membership.active_members.filter_map do |m|
        next unless m[:entity_kind] == :human
        low_skills = m[:skills].select { |_k, lvl| lvl < Integer(target_level) }.keys
        if low_skills.any? || m[:verified_accomplishments].empty?
          {
            member_id: m[:member_id],
            skills_below_target: low_skills,
            objectives: m[:objectives],
            recommended_action: :enroll_lightek_university_pathway
          }
        end
      end
    end

    def enroll_and_complete_university_pathway(member_id:, pathway_name:, domain:, skill_awarded:, achieved_level:, practical_project_title:)
      m = @membership.fetch_active_member!(member_id)
      acc = @membership.record_verified_accomplishment(
        member_id: m[:member_id],
        title: "#{pathway_name}: #{practical_project_title}",
        domain: domain,
        skill_awarded: skill_awarded,
        new_level: achieved_level,
        verified_by: "lightek_university"
      )
      payload = {
        member_id: m[:member_id],
        pathway_name: pathway_name.to_s,
        skill_awarded: skill_awarded.to_sym,
        achieved_level: Integer(achieved_level),
        accomplishment: acc
      }
      dispatch(:university, :pathway_completed, payload)
      payload
    end

    def route_economic_opportunity(
      member_id:,
      opportunity_type:,
      title:,
      gross_compensation_usd:,
      dymond_bank_account_id:,
      financial_wellness_check: true
    )
      m = @membership.fetch_active_member!(member_id)
      raise SecurityError, "Only human members may receive direct compensation payouts" unless m[:entity_kind] == :human
      raise SecurityError, "Member privacy prohibits external paid work routing" unless m[:privacy][:open_to_paid_work] == true

      amount = Float(gross_compensation_usd)
      raise ArgumentError, "Compensation must be >= 0" if amount < 0.0

      record = {
        opportunity_id: "econ_#{SecureRandom.hex(5)}",
        member_id: m[:member_id],
        opportunity_type: opportunity_type.to_sym,
        title: title.to_s,
        transparent_compensation_usd: amount.round(2),
        dymond_bank_account_id: dymond_bank_account_id.to_s,
        disbursed_via: :dymond_bank_interface,
        created_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
      }

      dispatch(:commerce, :opportunity_matched, record)
      dispatch(:dymond_bank, :transparent_payout_instruction, record)
      if financial_wellness_check
        dispatch(:financial_intelligence, :post_payout_allocation_guidance, {
          member_id: m[:member_id],
          net_income_event_usd: record[:transparent_compensation_usd]
        })
      end
      record
    end

    def dispatch(target, event_name, payload)
      evt = { target: target, event: event_name, payload: payload, at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ") }
      @ecosystem_events << evt
      hook = @hooks[target]
      hook.call(event_name, payload) if hook.respond_to?(:call)
      evt
    end

    private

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
