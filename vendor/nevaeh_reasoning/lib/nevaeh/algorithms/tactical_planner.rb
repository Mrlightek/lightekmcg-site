# frozen_string_literal: true

module LightekReasoning
  module Algorithms
    # 6. Tactical Planning:
    # Breaks an objective into small, independently verifiable milestones
    # ordered by actual dependencies and incremental validation gates in O(V + E) time.
    class TacticalPlanner
      Milestone = Struct.new(
        :id,
        :title,
        :depends_on,
        :effort_units,
        :validation_gate,
        :deliverable,
        :parallelizable,
        keyword_init: true
      ) do
        def to_h
          {
            id: id,
            title: title,
            depends_on: depends_on,
            effort_units: effort_units,
            validation_gate: validation_gate,
            deliverable: deliverable,
            parallelizable: parallelizable
          }
        end
      end

      def plan(objective:, milestones:, trace: nil)
        t0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)

        ms_list = milestones.each_with_index.map do |m, idx|
          id = (m[:id] || m["id"] || "m_#{idx + 1}").to_s
          deps = Array(m[:depends_on] || m["depends_on"] || []).map(&:to_s).uniq
          Milestone.new(
            id: id,
            title: (m[:title] || m["title"] || id).to_s,
            depends_on: deps,
            effort_units: (m[:effort] || m["effort"] || 1.0).to_f,
            validation_gate: (m[:validation_gate] || m["validation_gate"] || "verify_#{id}").to_s,
            deliverable: (m[:deliverable] || m["deliverable"] || "output_#{id}").to_s,
            parallelizable: deps.empty?
          )
        end

        by_id = ms_list.each_with_object({}) { |m, h| h[m.id] = m }
        in_deg = Hash.new(0)
        dependents = Hash.new { |h, k| h[k] = [] }

        ms_list.each do |m|
          in_deg[m.id] = 0
          m.depends_on.each do |d|
            if by_id.key?(d)
              in_deg[m.id] += 1
              dependents[d] << m.id
            end
          end
        end

        ready = ms_list.select { |m| in_deg[m.id].zero? }.sort_by { |m| [m.effort_units, m.id] }
        ordered = []
        scheduled = {}

        until ready.empty?
          next_ms = ready.shift
          next if scheduled[next_ms.id]

          scheduled[next_ms.id] = true
          ordered << next_ms

          newly_ready = []
          dependents[next_ms.id].each do |dep_id|
            in_deg[dep_id] -= 1
            newly_ready << by_id[dep_id] if in_deg[dep_id].zero?
          end
          unless newly_ready.empty?
            ready.concat(newly_ready)
            ready.sort_by! { |m| [m.effort_units, m.id] }
          end
        end

        # Fallback if cyclic dependencies existed
        if ordered.length < ms_list.length
          ms_list.reject { |m| scheduled[m.id] }.sort_by { |m| [m.effort_units, m.id] }.each do |m|
            ordered << m
          end
        end

        total_effort = ordered.sum(&:effort_units).round(4)
        parallel_ids = ordered.select(&:parallelizable).map(&:id)
        elapsed_ms = ((Process.clock_gettime(Process::CLOCK_MONOTONIC) - t0) * 1000.0).round(4)

        result = {
          objective: objective.to_s,
          milestones: ordered.map(&:to_h),
          parallelizable_milestone_ids: parallel_ids,
          milestone_count: ordered.length,
          total_effort_units: total_effort,
          validation_strategy: "validate_each_milestone_before_advancing"
        }

        trace&.record(
          algorithm: "tactical_planning",
          inputs: {
            objective: objective.to_s,
            raw_milestone_count: ms_list.length
          },
          rules_applied: [
            "order_milestones_by_actual_dependencies_and_smallest_effort",
            "preserve_parallel_independence_for_unconstrained_milestones",
            "attach_explicit_validation_gate_to_every_milestone"
          ],
          calculations: {
            total_effort_units: total_effort,
            milestones_scheduled: ordered.length,
            parallelizable_count: parallel_ids.length
          },
          assumptions_used: [
            "smaller_independently_validated_increments_reduce_integration_risk"
          ],
          decision: {
            execution_sequence_count: ordered.length,
            parallelizable_milestone_ids: parallel_ids
          },
          validation_result: {
            valid: ordered.length == ms_list.length,
            checks: [{ name: "all_milestones_scheduled", passed: ordered.length == ms_list.length }]
          },
          metrics: { elapsed_ms: elapsed_ms, operations: ms_list.length }
        )

        result
      end
    end
  end
end
