# frozen_string_literal: true

require "securerandom"
require_relative "membership"

module NerdGang
  class OrganizationStructure
    VALID_CHAPTER_MODES = %i[human_only machine_only mixed].freeze

    attr_reader :chapters, :divisions, :resources, :accountability_reviews, :conflicts, :succession_plans, :delegations

    def initialize(membership:, persistence_hook: nil)
      @membership = membership
      @persistence_hook = persistence_hook
      @chapters = {}
      @divisions = {}
      @resources = {}
      @accountability_reviews = []
      @conflicts = []
      @succession_plans = {}
      @delegations = []
    end

    def create_chapter(
      chapter_id:,
      name:,
      region:,
      international: false,
      chapter_mode: :mixed,
      lead_member_id: nil,
      proposed_by_member_id: nil,
      approved_by_owner: true
    )
      mode = chapter_mode.to_sym
      raise ArgumentError, "Unsupported chapter_mode: #{mode}" unless VALID_CHAPTER_MODES.include?(mode)

      if proposed_by_member_id
        proposer = @membership.fetch_active_member!(proposed_by_member_id)
        if proposer[:entity_kind] == :server_instance
          allowed_auth = @membership.verify_server_authorization(
            member_id: proposer[:member_id],
            action: :create_chapter,
            chapter_id: chapter_id,
            approved_by_owner: approved_by_owner
          )
          raise SecurityError, "Server instance #{proposer[:member_id]} lacks owner approval to establish chapter #{chapter_id}" unless allowed_auth
        end
      end

      id = chapter_id.to_s.strip
      raise ArgumentError, "chapter_id is required" if id.empty?
      @chapters[id] = {
        chapter_id: id,
        name: name.to_s,
        region: region.to_s,
        international: international == true,
        chapter_mode: mode,
        member_ids: lead_member_id ? [lead_member_id.to_s] : [],
        lead_member_id: lead_member_id&.to_s,
        backup_lead_ids: []
      }
      persist(:chapter_created, @chapters[id])
      @chapters[id]
    end

    def join_chapter(chapter_id:, member_id:, voluntary_or_authorized: true)
      raise SecurityError, "Joining chapter requires explicit consent or authorization" unless voluntary_or_authorized == true
      ch = @chapters.fetch(chapter_id.to_s)
      m = @membership.fetch_active_member!(member_id)

      if ch[:chapter_mode] == :human_only && m[:entity_kind] != :human
        raise SecurityError, "Chapter #{chapter_id} is restricted to human members"
      elsif ch[:chapter_mode] == :machine_only && m[:entity_kind] != :server_instance
        raise SecurityError, "Chapter #{chapter_id} is restricted to machine/server instances"
      end

      if m[:entity_kind] == :server_instance
        allowed = @membership.verify_server_authorization(member_id: m[:member_id], action: :join_chapter, chapter_id: chapter_id)
        raise SecurityError, "Server instance #{m[:member_id]} is not authorized for chapter #{chapter_id}" unless allowed
      end

      ch[:member_ids] << m[:member_id] unless ch[:member_ids].include?(m[:member_id])
      m[:chapters] << ch[:chapter_id] unless m[:chapters].include?(ch[:chapter_id])
      persist(:chapter_joined, { chapter_id: ch[:chapter_id], member_id: m[:member_id] })
      ch
    end

    def establish_delegated_role(unit_id:, member_id:, role_title:, scope:, approved_by_owner_or_governance: false)
      raise SecurityError, "Delegated coordination role requires owner or governance approval" unless approved_by_owner_or_governance == true
      m = @membership.fetch_active_member!(member_id)
      rec = {
        delegation_id: "del_#{SecureRandom.hex(5)}",
        unit_id: unit_id.to_s,
        member_id: m[:member_id],
        role_title: role_title.to_s,
        scope: scope.to_sym,
        active: true,
        created_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
      }
      @delegations << rec
      m[:delegated_responsibilities] << "#{unit_id}:#{role_title}" unless m[:delegated_responsibilities].include?("#{unit_id}:#{role_title}")
      persist(:role_delegated, rec)
      rec
    end

    def reassign_unavailable_instance_responsibilities(unavailable_member_id:, replacement_member_id:, approved_by_owner_or_governance: false)
      raise SecurityError, "Reassignment requires owner or governance approval" unless approved_by_owner_or_governance == true
      repl = @membership.fetch_active_member!(replacement_member_id)
      unavail = members_or_nil(unavailable_member_id)

      reassigned = []
      @delegations.each do |d|
        if d[:member_id] == unavailable_member_id.to_s && d[:active]
          d[:active] = false
          new_del = {
            delegation_id: "del_#{SecureRandom.hex(5)}",
            unit_id: d[:unit_id],
            member_id: repl[:member_id],
            role_title: d[:role_title],
            scope: d[:scope],
            reassigned_from: unavailable_member_id.to_s,
            active: true,
            created_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
          }
          @delegations << new_del
          repl[:delegated_responsibilities] << "#{d[:unit_id]}:#{d[:role_title]}"
          reassigned << new_del
        end
      end

      if unavail
        unavail[:delegated_responsibilities] = []
      end

      evt = {
        from_member_id: unavailable_member_id.to_s,
        to_member_id: repl[:member_id],
        reassigned_delegations: reassigned,
        at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
      }
      persist(:responsibilities_reassigned, evt)
      evt
    end

    def create_division(division_id:, name:, domain:, lead_member_id: nil)
      id = division_id.to_s.strip
      raise ArgumentError, "division_id is required" if id.empty?
      @divisions[id] = {
        division_id: id,
        name: name.to_s,
        domain: domain.to_sym,
        lead_member_id: lead_member_id&.to_s,
        backup_lead_ids: []
      }
      @divisions[id]
    end

    def register_shared_resource(resource_id:, name:, resource_type:, owner_chapter_id:, capacity: 1, owner_approved: true)
      raise SecurityError, "Shared resource registration requires owner approval" unless owner_approved == true
      id = resource_id.to_s.strip
      raise ArgumentError, "resource_id is required" if id.empty?
      @resources[id] = {
        resource_id: id,
        name: name.to_s,
        resource_type: resource_type.to_sym,
        owner_chapter_id: owner_chapter_id.to_s,
        capacity: Integer(capacity),
        allocated_to_mission: nil,
        available: true
      }
      @resources[id]
    end

    def available_resources(resource_type: nil)
      @resources.values.select do |r|
        r[:available] && (resource_type.nil? || r[:resource_type] == resource_type.to_sym)
      end
    end

    def record_accountability_review(leader_id:, reviewer_ids:, rating:, notes:)
      reviewers = Array(reviewer_ids).map(&:to_s).uniq
      raise ArgumentError, "At least 2 member reviewers required for accountability review" if reviewers.length < 2

      rev = {
        review_id: "rev_#{SecureRandom.hex(5)}",
        leader_id: leader_id.to_s,
        reviewer_count: reviewers.length,
        rating: Float(rating).clamp(1.0, 5.0),
        notes: notes.to_s,
        recorded_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
      }
      @accountability_reviews << rev
      rev
    end

    def resolve_conflict(case_id:, parties:, mediator_id:, resolution_summary:, agreed_by_all_parties: false)
      raise SecurityError, "Conflict resolution requires mutual agreement of parties" unless agreed_by_all_parties == true
      rec = {
        case_id: case_id.to_s,
        parties: Array(parties).map(&:to_s),
        mediator_id: mediator_id.to_s,
        resolution_summary: resolution_summary.to_s,
        status: :resolved_mutually,
        resolved_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
      }
      @conflicts << rec
      rec
    end

    def configure_succession_plan(unit_type:, unit_id:, primary_lead_id:, backup_lead_ids:, knowledge_artifact_ids: [])
      backups = Array(backup_lead_ids).map(&:to_s).uniq - [primary_lead_id.to_s]
      raise ArgumentError, "At least one backup leader is required for resilience" if backups.empty?

      plan = {
        unit_type: unit_type.to_sym,
        unit_id: unit_id.to_s,
        primary_lead_id: primary_lead_id.to_s,
        backup_lead_ids: backups,
        knowledge_artifact_ids: Array(knowledge_artifact_ids).map(&:to_s),
        updated_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
      }
      @succession_plans["#{unit_type}:#{unit_id}"] = plan

      if unit_type.to_sym == :chapter && @chapters[unit_id.to_s]
        @chapters[unit_id.to_s][:lead_member_id] = primary_lead_id.to_s
        @chapters[unit_id.to_s][:backup_lead_ids] = backups
      elsif unit_type.to_sym == :division && @divisions[unit_id.to_s]
        @divisions[unit_id.to_s][:lead_member_id] = primary_lead_id.to_s
        @divisions[unit_id.to_s][:backup_lead_ids] = backups
      end

      plan
    end

    def execute_succession!(unit_type:, unit_id:, reason: "leader_unavailable")
      key = "#{unit_type}:#{unit_id}"
      plan = @succession_plans[key]
      raise KeyError, "No succession plan configured for #{key}" unless plan

      next_lead = plan[:backup_lead_ids].find do |bid|
        m = @membership.members[bid]
        m && m[:status] == :active
      end
      raise SecurityError, "No active backup leader available for #{key}" unless next_lead

      previous_lead = plan[:primary_lead_id]
      plan[:primary_lead_id] = next_lead
      plan[:backup_lead_ids] = plan[:backup_lead_ids] - [next_lead]

      if unit_type.to_sym == :chapter && @chapters[unit_id.to_s]
        @chapters[unit_id.to_s][:lead_member_id] = next_lead
      elsif unit_type.to_sym == :division && @divisions[unit_id.to_s]
        @divisions[unit_id.to_s][:lead_member_id] = next_lead
      end

      event = {
        unit_type: unit_type.to_sym,
        unit_id: unit_id.to_s,
        previous_lead_id: previous_lead,
        new_lead_id: next_lead,
        preserved_knowledge_ids: plan[:knowledge_artifact_ids],
        reason: reason.to_s,
        transitioned_at: Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
      }
      persist(:leadership_succession, event)
      event
    end

    private

    def members_or_nil(id)
      @membership.members[id.to_s]
    end

    def persist(event_type, payload)
      @persistence_hook.call(event_type, payload) if @persistence_hook.respond_to?(:call)
    end
  end
end
