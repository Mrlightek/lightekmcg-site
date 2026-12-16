# frozen_string_literal: true

require "json"
require "digest"
require "securerandom"

module LightekCognition
  module LTI
    class Engine
      FUNDAMENTALS = %i[
        binary_math_boolean_logic
        digital_analog_electronics
        transistors_logic_gates
        digital_circuits
        processor_architecture
        instruction_sets
        memory_architecture
        storage_systems
        data_representation
        input_output_systems
        interrupts_device_communication
        computational_complexity
        algorithms_data_structures
      ].freeze

      LANGUAGES = %i[
        ruby_rails
        swift_appkit_swiftui
        objective_c
        c_cpp
        csharp
        python
        javascript_typescript
        html_css
        sql
        assembly
      ].freeze

      NERD_GANG_TECH_DIVISIONS = %i[
        software_engineering
        operating_system_development
        hardware_engineering
        embedded_systems
        networking_telecommunications
        cloud_infrastructure
        database_engineering
        graphics_multimedia
        technical_support
        technology_research_development
      ].freeze

      attr_reader :custom_languages, :knowledge_entries, :failed_experiments,
                  :staged_patches, :missions, :reasoning_ops, :avoided_computations

      def initialize(
        li_hook: nil,
        lsi_hook: nil,
        lci_hook: nil,
        lfi_hook: nil,
        lmi_hook: nil,
        lrsi_hook: nil,
        experiential_hook: nil,
        nerd_gang_hook: nil,
        university_hook: nil,
        studio_hook: nil,
        ai_coder_hook: nil,
        sandbox_hook: nil,
        persistence_hook: nil,
        persistence_load_hook: nil
      )
        @hooks = {
          li: li_hook,
          lsi: lsi_hook,
          lci: lci_hook,
          lfi: lfi_hook,
          lmi: lmi_hook,
          lrsi: lrsi_hook,
          experiential: experiential_hook,
          nerd_gang: nerd_gang_hook,
          university: university_hook,
          studio: studio_hook,
          ai_coder: ai_coder_hook,
          sandbox: sandbox_hook,
          persistence: persistence_hook,
          persistence_load: persistence_load_hook
        }
        @custom_languages = {}
        @knowledge_entries = {}
        @failed_experiments = []
        @staged_patches = []
        @missions = []
        @reasoning_ops = 0
        @avoided_computations = 0
      end

      def register_language(name:, paradigm:, notes: "")
        @reasoning_ops += 1
        sym = name.to_sym
        @custom_languages[sym] = { language: sym, paradigm: paradigm.to_s, notes: notes.to_s }
        @custom_languages[sym]
      end

      def supported_languages
        LANGUAGES + @custom_languages.keys
      end

      # 1. Fundamental technology intelligence & combination
      def combine_fundamentals(principles:, objective:, physical_basis:, maturity_stage: :theoretical_proposal)
        @reasoning_ops += 1
        plist = Array(principles).map(&:to_sym)
        raise ArgumentError, "At least one fundamental principle is required" if plist.empty?
        raise ArgumentError, "Invalid maturity_stage: #{maturity_stage}" unless %i[theoretical_proposal simulation prototype physically_verified].include?(maturity_stage.to_sym)

        combo = {
          combination_id: "fcomb_#{SecureRandom.hex(4)}",
          principles: plist,
          objective: objective.to_s,
          physical_basis: physical_basis.to_s,
          maturity_stage: maturity_stage.to_sym,
          created_at: utc_now
        }
        emit(:lsi, :fundamental_principles_combined, combo)
        combo
      end

      # 2. Software engineering: root-cause diagnosis, algorithm improvement, reviewable patch (never auto-merged)
      def diagnose_and_patch_software(
        language:,
        symptom:,
        root_cause:,
        fix_summary:,
        tests_passed:,
        regression_passed:,
        security_passed:
      )
        @reasoning_ops += 1
        raise SecurityError, "Cannot stage software patch if tests, regression, or security checks failed" unless tests_passed == true && regression_passed == true && security_passed == true

        patch = {
          patch_id: "lti_patch_#{SecureRandom.hex(4)}",
          language: language.to_sym,
          symptom: symptom.to_s,
          root_cause: root_cause.to_s,
          fix_summary: fix_summary.to_s,
          tests_passed: true,
          regression_passed: true,
          security_passed: true,
          auto_merged_to_production: false,
          requires_authorized_review: true,
          created_at: utc_now
        }
        @staged_patches << patch
        emit(:ai_coder, :reviewable_patch_prepared, patch)
        emit(:sandbox, :patch_verified_in_sandbox, patch)
        patch
      end

      # Improve inefficient algorithm while preserving exact output equivalence
      def optimize_algorithm_gcd(a:, b:)
        @reasoning_ops += 1
        x = Integer(a).abs
        y = Integer(b).abs
        steps = 0
        while y != 0
          steps += 1
          x, y = y, x % y
        end
        { gcd: x, euclidean_steps: steps, complexity: "O(log(min(a,b)))" }
      end

      # 4. Network subnetting design & validation (IPv4 CIDR)
      def design_ipv4_subnet(base_ip:, prefix_len:, required_hosts:)
        @reasoning_ops += 1
        plen = Integer(prefix_len)
        raise ArgumentError, "Invalid IPv4 prefix length: #{plen}" unless (1..30).include?(plen)
        host_bits = 32 - plen
        usable_hosts = (2**host_bits) - 2
        hosts_needed = Integer(required_hosts)
        valid = usable_hosts >= hosts_needed

        octets = base_ip.to_s.split(".").map { |o| Integer(o) }
        raise ArgumentError, "Invalid IPv4 address: #{base_ip}" unless octets.length == 4 && octets.all? { |o| (0..255).include?(o) }

        {
          cidr: "#{octets.join('.')}/#{plen}",
          usable_hosts: usable_hosts,
          required_hosts: hosts_needed,
          fits_requirement: valid,
          recommended_prefix: valid ? plen : [32 - Math.log2(hosts_needed + 2).ceil, 1].max
        }
      end

      # 5. Network connectivity fault diagnosis (coordinates security anomalies with LCI hook)
      def diagnose_network_fault(observed_symptoms:, security_anomaly: false)
        @reasoning_ops += 1
        syms = Array(observed_symptoms).map(&:to_sym)
        cause = if syms.include?(:dns_timeout) && syms.include?(:icmp_ok)
                  :dns_resolver_or_udp_53_filtering
                elsif syms.include?(:packet_loss_high) && syms.include?(:retransmits_high)
                  :link_congestion_or_duplex_mismatch
                elsif syms.include?(:route_flap)
                  :routing_convergence_or_redundant_path_issue
                else
                  :layer_by_layer_isolation_needed
                end

        diag = {
          diagnosis_id: "netdiag_#{SecureRandom.hex(4)}",
          symptoms: syms,
          probable_root_cause: cause,
          security_anomaly: security_anomaly == true,
          created_at: utc_now
        }
        emit(:lci, :network_security_review_requested, diag) if security_anomaly == true
        diag
      end

      # 7. Database query optimization over an actual in-process test database (Ruby array/hash table with index vs full scan)
      def benchmark_and_optimize_test_db(row_count: 2000, target_key: nil)
        @reasoning_ops += 1
        n = Integer(row_count)
        rows = Array.new(n) { |i| { id: i + 1, tenant_id: "t_#{i % 25}", payload: "val_#{i}" } }
        lookup_id = target_key ? Integer(target_key) : (n - 1)

        # Unindexed linear scan
        t0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
        scanned = 0
        found_scan = nil
        rows.each do |r|
          scanned += 1
          if r[:id] == lookup_id
            found_scan = r
            break
          end
        end
        t1 = Process.clock_gettime(Process::CLOCK_MONOTONIC)

        # Indexed B-tree/hash lookup
        t2 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
        index = {}
        rows.each { |r| index[r[:id]] = r }
        found_idx = index[lookup_id]
        t3 = Process.clock_gettime(Process::CLOCK_MONOTONIC)

        {
          row_count: n,
          actual_test_db_execution: true,
          unindexed_scan_steps: scanned,
          unindexed_wall_ms: ((t1 - t0) * 1000.0).round(4),
          indexed_lookup_steps: 1,
          indexed_wall_ms: ((t3 - t2) * 1000.0).round(4),
          results_identical: found_scan == found_idx
        }
      end

      # 6 & 13. Server capacity planning & technology economics (prefers better use of existing resources before new hardware)
      def plan_capacity_and_economics(
        current_cpu_util:,
        current_mem_util:,
        projected_growth_factor:,
        existing_optimization_headroom_pct: 20.0,
        monthly_cloud_cost_usd: 100.0,
        new_server_capex_usd: 1200.0
      )
        @reasoning_ops += 1
        cpu_u = Float(current_cpu_util)
        mem_u = Float(current_mem_util)
        growth = Float(projected_growth_factor)
        opt_pct = Float(existing_optimization_headroom_pct) / 100.0

        effective_demand_after_optimization = [cpu_u, mem_u].max * growth * (1.0 - opt_pct)
        new_hardware_needed = effective_demand_after_optimization > 0.85

        plan = {
          plan_id: "cap_#{SecureRandom.hex(4)}",
          effective_peak_utilization_after_optimization: effective_demand_after_optimization.round(4),
          optimize_existing_resources_first: true,
          new_hardware_recommended: new_hardware_needed,
          monthly_cloud_cost_usd: Float(monthly_cloud_cost_usd).round(2),
          new_server_capex_usd: Float(new_server_capex_usd).round(2),
          created_at: utc_now
        }
        emit(:lfi, :capacity_economics_evaluated, plan)
        emit(:nerd_gang, :capacity_plan_shared, plan)
        plan
      end

      # 8 & 9. Hardware compatibility evaluation & embedded diagnostic simulation (verified specs vs theoretical)
      def evaluate_hardware_compatibility(device_name:, verified_specs:, required_specs:)
        @reasoning_ops += 1
        v = verified_specs.transform_keys(&:to_sym)
        r = required_specs.transform_keys(&:to_sym)
        mismatches = []
        r.each do |k, req_val|
          ver_val = v[k]
          if ver_val.nil? || (ver_val.is_a?(Numeric) && req_val.is_a?(Numeric) && ver_val < req_val) || (!ver_val.is_a?(Numeric) && ver_val != req_val)
            mismatches << { spec: k, required: req_val, verified: ver_val }
          end
        end

        {
          device_name: device_name.to_s,
          verified_specs_used: true,
          theoretical_capability_assumed: false,
          compatible: mismatches.empty?,
          mismatches: mismatches
        }
      end

      def simulate_embedded_diagnostic(device_id:, bus_protocol:, voltage_mv:, expected_min_mv: 3000, expected_max_mv: 3600)
        @reasoning_ops += 1
        mv = Integer(voltage_mv)
        in_range = mv >= Integer(expected_min_mv) && mv <= Integer(expected_max_mv)
        {
          simulation_only: true,
          firmware_flashed: false,
          device_id: device_id.to_s,
          bus_protocol: bus_protocol.to_sym,
          measured_voltage_mv: mv,
          voltage_in_safe_range: in_range,
          action_taken: in_range ? :bus_healthy_no_flash : :isolate_rail_and_inspect_before_any_flash
        }
      end

      # 10 & 11. Graphics & multimedia engineering + CPU-based bounding-box/culled geometry optimization
      def solve_graphics_and_optimize_cpu(objects:, view_min_x:, view_max_x:, view_min_y:, view_max_y:)
        @reasoning_ops += 1
        objs = Array(objects)
        xmin = Float(view_min_x)
        xmax = Float(view_max_x)
        ymin = Float(view_min_y)
        ymax = Float(view_max_y)

        # Unculled pass over all objects
        t0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
        unculled_count = 0
        objs.each { |_o| unculled_count += 1 }
        t1 = Process.clock_gettime(Process::CLOCK_MONOTONIC)

        # CPU bounding-box culling pass (skips objects outside viewport)
        t2 = Process.clock_gettime(Process::CLOCK_MONOTONIC)
        visible = objs.select do |o|
          o[:x] >= xmin && o[:x] <= xmax && o[:y] >= ymin && o[:y] <= ymax
        end
        t3 = Process.clock_gettime(Process::CLOCK_MONOTONIC)

        res = {
          cpu_only_optimization: true,
          total_objects: objs.length,
          visible_objects_count: visible.length,
          culled_objects_count: objs.length - visible.length,
          unculled_wall_ms: ((t1 - t0) * 1000.0).round(4),
          culled_wall_ms: ((t3 - t2) * 1000.0).round(4)
        }
        emit(:studio, :cpu_geometry_optimization_evaluated, res)
        res
      end

      # 12. Candidate technical architecture from business requirements
      def design_candidate_architecture(system_name:, business_goals:, constraints: [])
        @reasoning_ops += 1
        arch = {
          architecture_id: "arch_#{SecureRandom.hex(4)}",
          system_name: system_name.to_s,
          goals: Array(business_goals).map(&:to_s),
          constraints: Array(constraints).map(&:to_s),
          components: %i[api_gateway service_workers relational_store cache_layer audit_and_metrics],
          maturity_stage: :theoretical_proposal,
          created_at: utc_now
        }
        emit(:lmi, :architecture_aligned_with_business_goals, arch)
        arch
      end

      # 14. Experiential technology intelligence: record failure/success with conditions & avoid repeating known failures
      def record_engineering_experiment(
        experiment_id:,
        domain:,
        condition_key:,
        succeeded:,
        summary:,
        reusable_solution_key: nil,
        reusable_solution_value: nil
      )
        @reasoning_ops += 1
        dom = domain.to_sym
        cond = condition_key.to_s
        prior_fail = @failed_experiments.find { |f| f[:domain] == dom && f[:condition_key] == cond }
        if prior_fail && succeeded == true
          @avoided_computations += 1
          return {
            status: :avoided_repeating_known_failure_condition,
            experiment_id: experiment_id.to_s,
            prior_failure: prior_fail
          }
        end

        if succeeded == true
          kid = (reusable_solution_key || "lti_k_#{Digest::SHA256.hexdigest("#{dom}:#{cond}")[0, 10]}").to_s
          entry = {
            knowledge_id: kid,
            domain: dom,
            condition_key: cond,
            summary: summary.to_s,
            solution_value: reusable_solution_value,
            recorded_at: utc_now
          }
          @knowledge_entries[kid] = entry
          emit(:li, :lti_knowledge_retained, entry)
          emit(:experiential, :lti_experience_recorded, entry)
          emit(:persistence, :lti_knowledge_persisted, entry)
          { status: :retained_success, knowledge: entry }
        else
          fail_rec = {
            failure_id: "lti_fail_#{SecureRandom.hex(4)}",
            domain: dom,
            condition_key: cond,
            summary: summary.to_s,
            recorded_at: utc_now
          }
          @failed_experiments << fail_rec
          emit(:experiential, :lti_failure_recorded, fail_rec)
          { status: :recorded_failure, failure: fail_rec }
        end
      end

      def retrieve_knowledge(knowledge_id)
        @reasoning_ops += 1
        hit = @knowledge_entries[knowledge_id.to_s]
        @avoided_computations += 1 if hit
        hit
      end

      def restore_knowledge_from_persistence!
        @reasoning_ops += 1
        hook = @hooks[:persistence_load]
        return false unless hook.respond_to?(:call)
        loaded = hook.call
        return false unless loaded.is_a?(Hash)
        Array(loaded[:knowledge_entries]).each do |k|
          sk = deep_sym(k)
          @knowledge_entries[sk[:knowledge_id].to_s] = sk
        end
        Array(loaded[:failed_experiments]).each do |f|
          @failed_experiments << deep_sym(f)
        end
        true
      end

      # 15 & 16. Nerd Gang technology mission & LRSI collaboration
      def coordinate_tech_mission(
        mission_id:,
        division:,
        member_ids:,
        tasks:,
        hq_approved:,
        approver_id:
      )
        @reasoning_ops += 1
        members = Array(member_ids).map(&:to_s)
        raise ArgumentError, "At least 3 members required" if members.length < 3
        raise SecurityError, "Headquarters approval required" unless hq_approved == true && !approver_id.to_s.strip.empty?

        m = {
          mission_id: mission_id.to_s,
          division: division.to_sym,
          member_ids: members,
          tasks: Array(tasks),
          approved_by: approver_id.to_s,
          created_at: utc_now
        }
        @missions << m
        emit(:nerd_gang, :tech_mission_coordinated, m)
        m
      end

      def collaborate_with_lrsi(objective_id:, engineering_hypothesis:, baseline_score:, improved_score:, hq_approved:, approver_id:)
        @reasoning_ops += 1
        raise SecurityError, "LRSI collaboration requires HQ approval" unless hq_approved == true && !approver_id.to_s.strip.empty?
        delta = (Float(improved_score) - Float(baseline_score)).round(4)
        rec = {
          collaboration_id: "lrsi_collab_#{SecureRandom.hex(4)}",
          objective_id: objective_id.to_s,
          engineering_hypothesis: engineering_hypothesis.to_s,
          baseline_score: Float(baseline_score).round(4),
          improved_score: Float(improved_score).round(4),
          net_gain: delta,
          approved_by: approver_id.to_s,
          created_at: utc_now
        }
        emit(:lrsi, :lti_lrsi_improvement_validated, rec)
        rec
      end

      # 18. Strict governance: reject unauthorized infrastructure or firmware modification
      def enforce_authorized_action!(action_type:, authorized:, target:)
        @reasoning_ops += 1
        act = action_type.to_sym
        if %i[modify_prod_infra flash_unverified_firmware expand_permissions spend_unapproved_resources bypass_security].include?(act) && authorized != true
          raise SecurityError, "Unauthorized action '#{act}' rejected on target '#{target}'"
        end
        { action: act, target: target.to_s, authorized: authorized == true, allowed: true }
      end

      def current_rss_mb
        if File.readable?("/proc/self/status")
          line = File.readlines("/proc/self/status").find { |l| l.start_with?("VmRSS:") }
          return (line.split[1].to_f / 1024.0).round(2) if line
        end
        (`ps -o rss= -p #{Process.pid}`.to_f / 1024.0).round(2)
      end

      private

      def emit(hook_key, event_name, payload)
        h = @hooks[hook_key]
        h.call(event_name, payload) if h.respond_to?(:call)
      end

      def utc_now
        Time.now.utc.strftime("%Y-%m-%dT%H:%M:%SZ")
      end

      def deep_sym(obj)
        case obj
        when Hash
          obj.each_with_object({}) { |(k, v), acc| acc[k.to_sym] = deep_sym(v) }
        when Array
          obj.map { |v| deep_sym(v) }
        else
          obj
        end
      end
    end
  end
end
