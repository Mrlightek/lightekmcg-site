# frozen_string_literal: true

require Rails.root.join("vendor/lightek_cognition/modules/lfi_complete_deliverable/lib/nevaeh/lfi/core_intelligence").to_s
require Rails.root.join("vendor/lightek_cognition/modules/lightek_marketing_intelligence/lib/lightek/marketing/creative_pr_revenue").to_s
require Rails.root.join("vendor/lightek_cognition/modules/lightek_marketing_intelligence/lib/lightek/marketing/experiential_and_nerd_gang").to_s
require Rails.root.join("vendor/lightek_cognition/modules/nerd_gang_digital_expanded/lib/nerd_gang/collective_intelligence").to_s
require Rails.root.join("vendor/lightek_cognition/modules/nevaeh_experiential_complete/lib/nevaeh/discovery/discovery_engine").to_s

module NevaehOs
  # Read-only analytical adapters. BrainOperations authorizes the caller before entry.
  module StudioAnalysis
    CAPABILITIES = %w[
      nevaeh.brain.lsi.optics nevaeh.brain.lsi.acoustics nevaeh.brain.lsi.kinematics
      nevaeh.brain.lsi.lighting nevaeh.brain.lti.languages nevaeh.brain.lmi.channels
      nevaeh.brain.lmi.experiment nevaeh.brain.lmi.brief money.brain.lfi.reserves
      nevaeh.brain.discovery.decompose nevaeh.brain.discovery.compare nevaeh.brain.nerd_gang.coverage
    ].freeze
    SKILLS = %w[animation voice music editing research accessibility].freeze
    Roster = Data.define(:active_members)

    module_function

    def call(capability, payload)
      case capability
      when "nevaeh.brain.lsi.optics"
        fields(payload, %w[focal_length_mm aperture_f_num subject_distance_m])
        focal = number(payload, "focal_length_mm", 1..2000)
        distance = number(payload, "subject_distance_m", 0.01..100_000)
        raise ArgumentError, "Subject must be beyond the focal length" unless distance * 1000 > focal
        science.compute_camera_optics(focal_length_mm: focal, subject_distance_m: distance,
          aperture_f_num: number(payload, "aperture_f_num", 0.1..128))
      when "nevaeh.brain.lsi.acoustics"
        fields(payload, %w[length_m width_m height_m avg_absorption_coeff])
        science.analyze_room_acoustics(length_m: number(payload, "length_m", 0.1..1000),
          width_m: number(payload, "width_m", 0.1..1000), height_m: number(payload, "height_m", 0.1..1000),
          avg_absorption_coeff: number(payload, "avg_absorption_coeff", 0.001..1))
      when "nevaeh.brain.lsi.kinematics"
        fields(payload, %w[upper_arm_m forearm_m shoulder_deg elbow_deg])
        science.compute_joint_kinematics(upper_arm_m: number(payload, "upper_arm_m", 0.01..5),
          forearm_m: number(payload, "forearm_m", 0.01..5), shoulder_deg: number(payload, "shoulder_deg", -360..360),
          elbow_deg: number(payload, "elbow_deg", -360..360))
      when "nevaeh.brain.lsi.lighting"
        fields(payload, %w[room_area_m2 luminaire_lumens luminaire_count])
        science.calculate_room_lighting(room_area_m2: number(payload, "room_area_m2", 0.1..100_000),
          luminaire_lumens: number(payload, "luminaire_lumens", 0..10_000_000),
          luminaire_count: BrainOperations.integer!(payload["luminaire_count"], 1, 10_000))
      when "nevaeh.brain.lti.languages"
        fields(payload, [])
        LightekCognition::LTI::Engine.new.supported_languages
      when "nevaeh.brain.lmi.channels"
        fields(payload, [])
        LightekCognition::Marketing::FoundationsAndStrategy.new.list_channels
      when "nevaeh.brain.lmi.experiment"
        fields(payload, %w[projected observed control])
        result = LightekCognition::Marketing::ExperientialAndNerdGang.new.run_campaign_experiment(
          experiment_id: "studio", strategy_key: "creative", audience_segment: "aggregate",
          condition_signature: "supplied", projected_conversion_rate: number(payload, "projected", 0..1),
          observed_conversion_rate: number(payload, "observed", 0..1), control_conversion_rate: number(payload, "control", 0..1))
        result.fetch(:experiment).slice(:lift_over_control, :causal_claim_justified, :correlation_only_warning)
      when "nevaeh.brain.lmi.brief"
        fields(payload, %w[organization facts])
        foundations = LightekCognition::Marketing::FoundationsAndStrategy.new
        draft = LightekCognition::Marketing::CreativePrRevenue.new(foundations: foundations).prepare_pr_brief(
          kind: :announcement, organization: text(payload["organization"]), verified_facts: texts(payload["facts"]))
        { organization: draft.fetch(:organization), supplied_claims: draft.fetch(:verified_facts), requires_verification: true }
      when "money.brain.lfi.reserves"
        fields(payload, %w[cash_balance monthly_income monthly_essential_expenses])
        values = payload.transform_values { |v| BrainOperations.money!(v) }
        raise ArgumentError, "Positive expenses required" unless values["monthly_essential_expenses"].to_f.positive?
        result = LightekCognition::LFI::CoreIntelligence.new.assess_cashflow_and_reserves(**values.symbolize_keys)
        LightekCognition::Brain.json_values(result)
      when "nevaeh.brain.discovery.decompose"
        fields(payload, %w[problem concepts])
        LightekCognition::Discovery::DiscoveryEngine.new.decompose_problem(
          domain: "studio", problem_statement: text(payload["problem"]), sub_concepts: texts(payload["concepts"]))
      when "nevaeh.brain.discovery.compare"
        fields(payload, %w[observed baseline samples])
        LightekCognition::Discovery::ExperienceMemory.new.evaluate_hypothesis(
          hypothesis_id: "studio", domain: "studio", condition_key: "supplied", candidate_key: "comparison",
          statement: "Observed rate exceeds baseline", observed_success_rate: number(payload, "observed", 0..1),
          baseline_rate: number(payload, "baseline", 0..1), sample_size: BrainOperations.integer!(payload["samples"], 1, 10_000_000))
      when "nevaeh.brain.nerd_gang.coverage"
        fields(payload, %w[skills roster])
        coverage(payload["skills"], payload["roster"])
      else
        raise ArgumentError, "Unknown analysis"
      end
    end

    def coverage(skills, roster)
      required = texts(skills).uniq
      raise ArgumentError, "Unknown production skill" unless (required - SKILLS).empty?
      raise ArgumentError, "Use anonymous skill levels" unless roster.is_a?(Array) && roster.size.between?(1, 100)
      members = roster.each_with_index.map do |row, index|
        raise ArgumentError, "Unknown skill" unless row.is_a?(Hash) && (row.keys - SKILLS).empty?
        levels = row.transform_values { |level| BrainOperations.integer!(level, 0, 5) }
        { member_id: index, skills: levels.symbolize_keys }
      end
      collective = ::NerdGang::CollectiveIntelligence.new(membership: Roster.new(members), organization: nil)
      gaps = collective.identify_skill_gaps(target_skills: required)
      { projection: true, dispatched: false, gaps: gaps.map { |gap| gap.except(:current_holders) } }
    end

    def science
      LightekCognition::Scientific::EngineeringDemonstrations.new
    end

    def fields(payload, names)
      BrainOperations.fields!(payload, names)
    end

    def number(payload, name, range)
      value = payload[name]
      raise ArgumentError, "Out of range" unless value.is_a?(Numeric) && range.cover?(value)
      value
    end

    def text(value)
      raise ArgumentError, "Supply short text" unless value.is_a?(String) && value.strip.size.between?(1, 400)
      value
    end

    def texts(values)
      raise ArgumentError, "Supply a list" unless values.is_a?(Array) && values.size.between?(1, 24)
      values.map { |value| text(value) }
    end
  end
end
