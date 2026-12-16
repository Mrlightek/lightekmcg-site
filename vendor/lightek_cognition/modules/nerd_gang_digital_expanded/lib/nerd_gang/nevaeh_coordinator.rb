# frozen_string_literal: true

require_relative "membership"
require_relative "organization"
require_relative "collective_intelligence"
require_relative "missions"

module NerdGang
  class NevaehCoordinator
    attr_reader :advisory_history

    def initialize(membership:, organization:, collective_intelligence:, missions:)
      @membership = membership
      @organization = organization
      @ci = collective_intelligence
      @missions = missions
      @advisory_history = []
    end

    def recommend_voluntary_team(required_skills:, min_level: 2)
      solvers = @ci.who_can_solve_problem(required_skills: required_skills, min_level: min_level)
      complementary = @ci.find_complementary_members(required_skills: required_skills, min_level: min_level)

      rec = {
        advisory_type: :voluntary_team_recommendation,
        requires_member_voluntary_opt_in: true,
        requires_leadership_approval: true,
        autonomous_authority_exercised: false,
        ranked_solvers: solvers,
        complementary_pairs: complementary
      }
      @advisory_history << rec
      rec
    end

    def match_mentors_for_member(member_id:, focus_skill:)
      mentee = @membership.fetch_active_member!(member_id)
      skill = focus_skill.to_sym
      mentee_lvl = mentee[:skills][skill] || 0

      candidates = @membership.active_members.select do |m|
        m[:member_id] != mentee[:member_id] && (m[:skills][skill] || 0) >= [mentee_lvl + 2, 3].max
      end.map { |m| m[:member_id] }

      rec = {
        advisory_type: :mentor_match_recommendation,
        mentee_id: mentee[:member_id],
        focus_skill: skill,
        recommended_mentors: candidates,
        requires_mutual_consent: true,
        autonomous_authority_exercised: false
      }
      @advisory_history << rec
      rec
    end

    def recommend_educational_pathways
      needing = @ci.members_needing_education(target_level: 3)
      rec = {
        advisory_type: :educational_pathway_recommendations,
        recommendations: needing,
        autonomous_authority_exercised: false
      }
      @advisory_history << rec
      rec
    end

    def identify_organizational_weaknesses(critical_skills: [])
      skill_gaps = @ci.identify_skill_gaps(target_skills: critical_skills, min_competent_members: 2, min_level: 3)
      units_without_backup = []

      @organization.chapters.each do |cid, ch|
        units_without_backup << "chapter:#{cid}" if Array(ch[:backup_lead_ids]).empty?
      end
      @organization.divisions.each do |did, div|
        units_without_backup << "division:#{did}" if Array(div[:backup_lead_ids]).empty?
      end

      rec = {
        advisory_type: :organizational_health_audit,
        skill_gaps: skill_gaps,
        single_point_leadership_risks: units_without_backup,
        active_missions_count: @missions.missions.values.count { |m| m[:status] == :active },
        autonomous_authority_exercised: false
      }
      @advisory_history << rec
      rec
    end
  end
end
