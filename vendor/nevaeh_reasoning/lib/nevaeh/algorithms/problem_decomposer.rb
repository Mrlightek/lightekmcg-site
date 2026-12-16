# frozen_string_literal: true

require "set"

module LightekReasoning
  module Algorithms
    # 1. Problem Decomposition:
    # Identifies known variables, unknown variables, constraints, relationships,
    # and partitions dependencies into weakly connected components while preserving
    # actual dependency edges and flagging independently executable subproblems.
    class ProblemDecomposer
      Subproblem = Struct.new(
        :id,
        :variables,
        :unknowns,
        :constraints,
        :equations_or_rules,
        :depends_on,
        :independently_executable,
        keyword_init: true
      ) do
        def to_h
          {
            id: id,
            variables: variables,
            unknowns: unknowns,
            constraints: constraints,
            equations_or_rules: equations_or_rules,
            depends_on: depends_on,
            independently_executable: independently_executable
          }
        end
      end

      def decompose(problem:, trace: nil)
        t0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)

        knowns = normalize_map(problem[:knowns] || problem["knowns"] || {})
        unknowns = Array(problem[:unknowns] || problem["unknowns"] || []).map(&:to_s).uniq
        constraints = Array(problem[:constraints] || problem["constraints"] || [])
        relations = Array(problem[:relations] || problem["relations"] || [])

        adj = Hash.new { |h, k| h[k] = [] }
        var_set = Set.new(knowns.keys + unknowns)

        rel_by_id = {}
        relations.each_with_index do |rel, idx|
          rel_id = (rel[:id] || rel["id"] || "rel_#{idx}").to_s
          rel_by_id[rel_id] = rel
          vars = Array(rel[:vars] || rel["vars"] || []).map(&:to_s).uniq
          deps = Array(rel[:depends_on] || rel["depends_on"] || []).map(&:to_s).uniq
          node_key = "relation:#{rel_id}"
          adj[node_key]

          vars.each do |v|
            var_set.add(v)
            adj[node_key] << "var:#{v}"
            adj["var:#{v}"] << node_key
          end

          # Connect explicit relation dependencies only if they reference another relation or variable
          deps.each do |d|
            target_key = rel_by_id.key?(d) || relations.any? { |r| (r[:id] || r["id"]).to_s == d } ? "relation:#{d}" : "var:#{d}"
            adj[node_key] << target_key
            adj[target_key] << node_key
          end
        end

        con_by_id = {}
        constraints.each_with_index do |c, idx|
          c_id = (c[:id] || c["id"] || "constraint_#{idx}").to_s
          con_by_id[c_id] = c
          vars = Array(c[:vars] || c["vars"] || []).map(&:to_s).uniq
          c_key = "constraint:#{c_id}"
          adj[c_key]
          vars.each do |v|
            var_set.add(v)
            adj[c_key] << "var:#{v}"
            adj["var:#{v}"] << c_key
          end
        end

        all_vars = var_set.to_a
        all_vars.each { |v| adj["var:#{v}"] }

        visited = {}
        components = []

        adj.keys.sort.each do |start_node|
          next if visited[start_node]

          queue = [start_node]
          visited[start_node] = true
          comp_nodes = []

          until queue.empty?
            curr = queue.shift
            comp_nodes << curr
            adj[curr].each do |nxt|
              unless visited[nxt]
                visited[nxt] = true
                queue << nxt
              end
            end
          end

          components << comp_nodes
        end

        unknown_set = Set.new(unknowns)
        subproblems = components.each_with_index.map do |nodes, i|
          comp_vars = nodes.select { |n| n.start_with?("var:") }.map { |n| n.delete_prefix("var:") }.sort
          comp_rels = nodes.select { |n| n.start_with?("relation:") }.map { |n| n.delete_prefix("relation:") }.sort
          comp_cons = nodes.select { |n| n.start_with?("constraint:") }.map { |n| n.delete_prefix("constraint:") }.sort

          comp_unknowns = comp_vars.select { |v| unknown_set.include?(v) }
          actual_deps = comp_rels.flat_map do |rid|
            r = rel_by_id[rid]
            r ? Array(r[:depends_on] || r["depends_on"] || []).map(&:to_s) : []
          end.uniq

          Subproblem.new(
            id: "subproblem_#{i + 1}",
            variables: comp_vars,
            unknowns: comp_unknowns,
            constraints: comp_cons.map { |cid| con_by_id[cid] },
            equations_or_rules: comp_rels.map { |rid| rel_by_id[rid] },
            depends_on: actual_deps,
            independently_executable: actual_deps.empty?
          )
        end

        ordered_subproblems = subproblems.sort_by do |sp|
          [sp.depends_on.length, sp.unknowns.length, sp.id]
        end

        independent_ids = ordered_subproblems.select(&:independently_executable).map(&:id)
        elapsed_ms = ((Process.clock_gettime(Process::CLOCK_MONOTONIC) - t0) * 1000.0).round(4)

        result = {
          known_variables: knowns,
          unknown_variables: unknowns,
          total_variables: all_vars.length,
          constraint_count: constraints.length,
          relation_count: relations.length,
          independent_subproblems: ordered_subproblems.map(&:to_h),
          independently_executable_subproblem_ids: independent_ids,
          subproblem_count: ordered_subproblems.length
        }

        trace&.record(
          algorithm: "problem_decomposition",
          inputs: {
            known_keys: knowns.keys.sort,
            unknowns_count: unknowns.length,
            constraints_count: constraints.length,
            relations_count: relations.length
          },
          rules_applied: [
            "partition_by_connected_variable_constraint_relation_graph",
            "preserve_actual_dependency_edges_without_artificial_chaining",
            "identify_independently_executable_subproblems"
          ],
          calculations: {
            nodes_explored: adj.keys.length,
            connected_components: components.length,
            independently_executable_count: independent_ids.length
          },
          assumptions_used: [
            "relations_and_constraints_coupled_iff_they_share_variables_or_explicit_dependencies"
          ],
          decision: {
            subproblem_ids: ordered_subproblems.map(&:id),
            independently_executable_subproblem_ids: independent_ids
          },
          validation_result: {
            valid: true,
            checks: [
              { name: "all_unknowns_covered", passed: (unknowns - ordered_subproblems.flat_map(&:unknowns)).empty? }
            ]
          },
          metrics: { elapsed_ms: elapsed_ms, operations: adj.keys.length }
        )

        result
      end

      private

      def normalize_map(h)
        h.each_with_object({}) { |(k, v), acc| acc[k.to_s] = v }
      end
    end
  end
end
