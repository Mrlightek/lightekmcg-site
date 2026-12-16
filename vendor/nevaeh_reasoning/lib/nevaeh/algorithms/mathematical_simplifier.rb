# frozen_string_literal: true

module LightekReasoning
  module Algorithms
    # 7. Mathematical Simplification:
    # Reduces expressions, redundant bounds, and algorithmic complexity /
    # data structure costs to their lowest practical terms.
    class MathematicalSimplifier
      # Simplifies linear combination terms like [{ coeff: 2.0, var: "x" }, { coeff: -2.0, var: "x" }, { coeff: 3.0, var: "y" }]
      def simplify_linear_terms(terms:, trace: nil)
        t0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)

        grouped = Hash.new(0.0)
        Array(terms).each do |t|
          v = (t[:var] || t["var"] || "_const").to_s
          c = (t[:coeff] || t["coeff"] || 0.0).to_f
          grouped[v] += c
        end

        simplified = []
        grouped.keys.sort.each do |k|
          val = grouped[k]
          next if val.abs < 1e-12

          simplified << { var: k, coeff: val.round(8) }
        end

        # Greatest common divisor scaling for integer coefficients when all coeffs are near-integers.
        int_coeffs = simplified.map { |s| s[:coeff] }
        if !int_coeffs.empty? && int_coeffs.all? { |c| (c - c.round).abs < 1e-9 }
          rounded = int_coeffs.map(&:round)
          g = rounded.map(&:abs).reduce(0) { |acc, n| acc.gcd(n) }
          if g > 1
            simplified.each { |s| s[:coeff] = (s[:coeff].round / g) }
          end
        end

        elapsed_ms = ((Process.clock_gettime(Process::CLOCK_MONOTONIC) - t0) * 1000.0).round(4)

        result = {
          original_term_count: terms.length,
          simplified_terms: simplified,
          simplified_term_count: simplified.length,
          terms_eliminated: terms.length - simplified.length
        }

        trace&.record(
          algorithm: "mathematical_simplifier",
          inputs: { original_term_count: terms.length },
          rules_applied: [
            "combine_like_terms",
            "prune_zero_coefficients",
            "factor_out_common_integer_gcd"
          ],
          calculations: {
            terms_eliminated: result[:terms_eliminated]
          },
          assumptions_used: [
            "addition_and_scalar_multiplication_are_commutative_and_associative_within_tolerance"
          ],
          decision: {
            simplified_terms: simplified
          },
          validation_result: {
            valid: true,
            checks: [{ name: "term_count_not_increased", passed: simplified.length <= terms.length }]
          },
          metrics: { elapsed_ms: elapsed_ms, operations: terms.length }
        )

        result
      end

      # Compares algorithmic complexity expressions for size N and recommends lower-cost form.
      def simplify_complexity(candidates:, n_value: 1000)
        n = [n_value.to_f, 1.0].max
        evaluated = candidates.map do |c|
          label = (c[:label] || c["label"] || "alg").to_s
          kind = (c[:order] || c["order"] || :linear).to_sym
          ops = case kind
                when :constant then 1.0
                when :log_n then Math.log2(n + 1.0)
                when :linear then n
                when :n_log_n then n * Math.log2(n + 1.0)
                when :quadratic then n * n
                when :cubic then n * n * n
                else n
                end
          { label: label, order: kind, estimated_ops_at_n: ops.round(2), n: n }
        end

        evaluated.sort_by! { |e| [e[:estimated_ops_at_n], e[:label]] }
        {
          n: n,
          ranked_forms: evaluated,
          recommended: evaluated.first
        }
      end
    end
  end
end
