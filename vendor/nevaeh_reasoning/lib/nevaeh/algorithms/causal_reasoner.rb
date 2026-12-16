# frozen_string_literal: true

require "set"

module LightekReasoning
  module Algorithms
    # 4. Causal Reasoning:
    # Models a directed causal graph (DAG), distinguishes downstream symptoms
    # from upstream root causes, identifies confounding paths, and computes
    # deterministic interventions do(node = value) in O(V + E) time.
    class CausalReasoner
      def analyze(nodes:, edges:, observed_values: {}, symptom_nodes: [], linear_weights: {}, intervention: nil, trace: nil)
        t0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)

        node_set = Set.new(Array(nodes).map(&:to_s))
        parents = Hash.new { |h, k| h[k] = [] }
        children = Hash.new { |h, k| h[k] = [] }
        parent_sets = Hash.new { |h, k| h[k] = Set.new }
        child_sets = Hash.new { |h, k| h[k] = Set.new }

        Array(edges).each do |e|
          from_n = (e[:from] || e["from"] || e[0]).to_s
          to_n = (e[:to] || e["to"] || e[1]).to_s
          node_set.add(from_n)
          node_set.add(to_n)
          if parent_sets[to_n].add?(from_n)
            parents[to_n] << from_n
          end
          if child_sets[from_n].add?(to_n)
            children[from_n] << to_n
          end
        end

        node_ids = node_set.to_a
        symptoms = Array(symptom_nodes).map(&:to_s).uniq

        ancestors_of_symptoms = {}
        symptoms.each do |sym|
          collect_ancestors(sym, parents, ancestors_of_symptoms)
        end

        root_causes = if symptoms.empty?
                        node_ids.select { |n| parents[n].empty? }.sort
                      else
                        node_ids.select { |n| parents[n].empty? && ancestors_of_symptoms[n] }.sort
                      end

        confounders = node_ids.select { |n| children[n].length >= 2 }.sort

        int_node = intervention ? (intervention[:node] || intervention["node"]).to_s : nil
        int_val = intervention ? (intervention[:value] || intervention["value"]).to_f : nil

        topo_order = topological_sort(node_ids, parents, children)
        eval_values = {}
        observed_values.each { |k, v| eval_values[k.to_s] = v.to_f }

        topo_order.each do |n|
          if int_node && n == int_node
            eval_values[n] = int_val
            next
          end

          ps = parents[n]
          next if ps.empty? && eval_values.key?(n)

          if ps.empty?
            eval_values[n] ||= 0.0
          else
            sum = ps.sum do |p|
              w_key = "#{p}->#{n}"
              w = linear_weights.fetch(w_key, linear_weights.fetch(w_key.to_sym, 1.0)).to_f
              w * eval_values.fetch(p, 0.0)
            end
            bias = linear_weights.fetch("bias:#{n}", linear_weights.fetch("bias:#{n}".to_sym, 0.0)).to_f
            eval_values[n] = (sum + bias).round(6)
          end
        end

        elapsed_ms = ((Process.clock_gettime(Process::CLOCK_MONOTONIC) - t0) * 1000.0).round(4)

        result = {
          topological_order: topo_order,
          symptom_nodes: symptoms,
          root_causes: root_causes,
          potential_confounders: confounders,
          intervention: int_node ? { node: int_node, value: int_val } : nil,
          computed_values: eval_values
        }

        trace&.record(
          algorithm: "causal_reasoning",
          inputs: {
            node_count: node_ids.length,
            edge_count: edges.length,
            symptoms: symptoms,
            intervention: result[:intervention]
          },
          rules_applied: [
            "distinguish_upstream_root_causes_from_downstream_symptoms",
            "identify_shared_ancestor_confounders",
            "evaluate_do_calculus_intervention_on_dag"
          ],
          calculations: {
            root_cause_count: root_causes.length,
            confounder_count: confounders.length
          },
          assumptions_used: [
            "causal_graph_is_acyclic",
            "intervention_cuts_incoming_edges_to_intervened_node"
          ],
          decision: {
            recommended_intervention_targets: root_causes,
            post_intervention_values_count: eval_values.length
          },
          validation_result: {
            valid: topo_order.length == node_ids.length,
            checks: [{ name: "dag_acyclic_check", passed: topo_order.length == node_ids.length }]
          },
          metrics: { elapsed_ms: elapsed_ms, operations: node_ids.length + edges.length }
        )

        result
      end

      private

      def collect_ancestors(node, parents, acc)
        stack = [node]
        until stack.empty?
          curr = stack.pop
          parents[curr].each do |p|
            next if acc[p]

            acc[p] = true
            stack << p
          end
        end
      end

      def topological_sort(node_ids, parents, children)
        in_deg = {}
        node_ids.each { |n| in_deg[n] = parents[n].length }
        ready = node_ids.select { |n| in_deg[n].zero? }.sort
        order = []
        head = 0

        while head < ready.length
          curr = ready[head]
          head += 1
          order << curr
          children[curr].each do |ch|
            in_deg[ch] -= 1
            ready << ch if in_deg[ch].zero?
          end
        end

        order
      end
    end
  end
end
