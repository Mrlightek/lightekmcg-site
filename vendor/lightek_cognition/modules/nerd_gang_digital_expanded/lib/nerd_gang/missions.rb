# frozen_string_literal: true

require "securerandom"
require_relative "membership"
require_relative "organization"
require_relative "collective_intelligence"

module NerdGang
  class MissionCoordinator
    ALLOWED_CATEGORIES = %i[
      software_development
      scientific_research
      authorized_cybersecurity
      business_development
      media_production
      community_assistance
      education_and_mentorship
      humanitarian_projects
    ].freeze

    attr_reader :missions, :intermediate_results, :failed_attempts

    def initialize(membership:, organization:, collective_intelligence:, persistence_hook: nil)
      @membership = membership
      @organization = organization
      @ci = collective_intelligence
      @persistence_hook = persistence_hook
      @missions = {}
      @intermediate_results = []
      @failed_attempts = []
    end

    def create_mission(
      mission_id:,
      title:,
      category:,
      chapters_involved: [],
      tasks: [],
      required_resource_types: [],
      authorization_scope: nil,
      reusable_solution_key: nil
    )
      cat = category.to_sym
      raise ArgumentError, "Unsupported mission category: #{cat}" unless ALLOWED_CATEGORIES.include?(cat)

      if cat == :authorized_cybersecurity
        auth = authorization_scope.to_s.strip
        raise SecurityError, "Authorized cybersecurity missions require explicit written authorization_scope" if auth.empty?
      end

      id = mission_id.to_s.strip
      raise ArgumentError, "mission_id is required" if id.empty?

      cached_solution = reusable_solution_key ? @ci.retrieve_reusable_solution(reusable_solution_key) : nil

      decomposed_tasks = Array(tasks).each_with_index.map do |t, idx|
        {
          task_id: t[:task_id]&.to_s || "#{id}_t#{idx + 1}",
          description: t[:description].to_s,
          required_skills: Array(t[:required_skills]).map(&:to_sym),
          assigned_member_id: nil,
          voluntary_opt_in: false,
          completed: !cached_solution.nil?,
          reused_solution_key: cached_solution ? reusable_solution_key.to_s : nil,
          deliverable_summary: cached_solution ? "Reused validated solution '#{reusable_solution_key}'" : nil
        }
      end

      allocated_resources = []
      Array(required_resource_types).each do |rtype|
        res = @organization.available_resources(resource_type: rtype).first
        if res
          res[:available] = false
          res[:allocated_to_mission] = id
          allocated_resources << res[:resource_id]
        end
      end

      mission = {
        mission_id: id,
        title: title.to_s,
        category: cat,
        chapters_involved: Array(chapters_involved).map(&:to_s),
        authorization_scope: authorization_scope&.to_s,
        reused_from_solution_key: cached_solution ? reusable_solution_key.to_s : nil,
        tasks: decomposed_tasks,
        allocated_resource_ids: allocated_resources,
        volunteers: [],
        status: :active,
        outcomes: nil,
        created_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
      }
      @missions[id] = mission
      persist(:mission_created, mission)
      mission
    end

    def volunteer_for_task(mission_id:, task_id:, member_id:, voluntary_consent: false)
      raise SecurityError, "Mission participation must be strictly voluntary or owner-authorized" unless voluntary_consent == true
      mission = @missions.fetch(mission_id.to_s)
      member = @membership.fetch_active_member!(member_id)

      if member[:entity_kind] == :server_instance
        allowed = @membership.verify_server_authorization(member_id: member[:member_id], action: :execute_task)
        raise SecurityError, "Server instance #{member[:member_id]} lacks authorization for task execution" unless allowed
      end

      task = mission[:tasks].find { |t| t[:task_id] == task_id.to_s }
      raise KeyError, "Unknown task #{task_id} in mission #{mission_id}" unless task

      task[:assigned_member_id] = member[:member_id]
      task[:voluntary_opt_in] = true
      mission[:volunteers] << member[:member_id] unless mission[:volunteers].include?(member[:member_id])
      persist(:task_assigned, { mission_id: mission_id, task: task })
      task
    end

    def record_intermediate_result(mission_id:, task_id:, stage:, payload:)
      mission = @missions.fetch(mission_id.to_s)
      rec = {
        result_id: "int_#{SecureRandom.hex(5)}",
        mission_id: mission[:mission_id],
        task_id: task_id.to_s,
        stage: stage.to_s,
        payload: payload,
        recorded_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
      }
      @intermediate_results << rec
      persist(:intermediate_result, rec)
      rec
    end

    def record_task_failure(mission_id:, task_id:, member_id:, reason:)
      mission = @missions.fetch(mission_id.to_s)
      rec = {
        failure_id: "mfail_#{SecureRandom.hex(5)}",
        mission_id: mission[:mission_id],
        task_id: task_id.to_s,
        member_id: member_id.to_s,
        reason: reason.to_s,
        recorded_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
      }
      @failed_attempts << rec
      persist(:task_failure, rec)
      rec
    end

    def reassign_unfinished_task(mission_id:, task_id:, new_member_id:, reason: "assignee_unavailable")
      mission = @missions.fetch(mission_id.to_s)
      new_member = @membership.fetch_active_member!(new_member_id)
      task = mission[:tasks].find { |t| t[:task_id] == task_id.to_s }
      raise KeyError, "Unknown task #{task_id}" unless task
      raise ArgumentError, "Task #{task_id} is already completed" if task[:completed]

      prev_assignee = task[:assigned_member_id]
      task[:assigned_member_id] = new_member[:member_id]
      task[:voluntary_opt_in] = true
      task[:reassigned_from] = prev_assignee
      task[:reassignment_reason] = reason.to_s
      mission[:volunteers] << new_member[:member_id] unless mission[:volunteers].include?(new_member[:member_id])
      persist(:task_reassigned, { mission_id: mission[:mission_id], task: task, from: prev_assignee, to: new_member[:member_id] })
      task
    end

    def complete_task(mission_id:, task_id:, deliverable_summary:, skill_awarded: nil, achieved_level: nil)
      mission = @missions.fetch(mission_id.to_s)
      task = mission[:tasks].find { |t| t[:task_id] == task_id.to_s }
      raise KeyError, "Unknown task #{task_id}" unless task
      raise SecurityError, "Task must have an assignee before completion" unless task[:voluntary_opt_in] && task[:assigned_member_id]

      task[:completed] = true
      task[:deliverable_summary] = deliverable_summary.to_s

      @membership.record_verified_accomplishment(
        member_id: task[:assigned_member_id],
        title: "#{mission[:title]} — #{task[:description]}",
        domain: mission[:category],
        skill_awarded: skill_awarded,
        new_level: achieved_level,
        verified_by: "mission_coordinator:#{mission[:mission_id]}"
      )
      persist(:task_completed, { mission_id: mission[:mission_id], task: task })
      task
    end

    def finalize_mission(
      mission_id:,
      measured_outcomes:,
      knowledge_summary: nil,
      lead_contributor_id: nil,
      solution_key: nil,
      solution_data: nil
    )
      mission = @missions.fetch(mission_id.to_s)
      raise SecurityError, "Cannot finalize mission with incomplete tasks" unless mission[:tasks].all? { |t| t[:completed] }

      mission[:allocated_resource_ids].each do |rid|
        res = @organization.resources[rid]
        if res
          res[:available] = true
          res[:allocated_to_mission] = nil
        end
      end

      mission[:status] = :completed
      mission[:outcomes] = measured_outcomes
      mission[:completed_at] = Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")

      if knowledge_summary && lead_contributor_id
        @ci.contribute_validated_knowledge(
          contributor_id: lead_contributor_id,
          domain: mission[:category],
          topic: mission[:title],
          summary: knowledge_summary,
          artifacts: mission[:tasks].map { |t| t[:deliverable_summary] },
          solution_key: solution_key,
          solution_data: solution_data,
          verified: true,
          voluntary: true
        )
      end

      if mission[:category] == :scientific_research
        @ci.dispatch(:scientific_intelligence, :mission_completed, {
          mission_id: mission[:mission_id],
          outcomes: measured_outcomes
        })
      end

      persist(:mission_completed, mission)
      mission
    end

    private

    def persist(event_type, payload)
      @persistence_hook.call(event_type, payload) if @persistence_hook.respond_to?(:call)
    end
  end
end
