# frozen_string_literal: true

require_relative "../../nevaeh"

module LightekReasoning
  module Demos
    # Demonstrates procedural material construction by combining textile weaving
    # and optical pointillism analogies with executable lattice principles.
    class ProceduralMaterial
      def initialize(engine = LightekReasoning::Engine.new)
        @engine = engine
      end

      def build(spec:)
        mat_id = spec[:material_id] || "woven_material"
        trace = @engine.new_trace(mat_id)
        ledger = @engine.new_ledger

        rows = (spec[:rows] || 8).to_i
        cols = (spec[:cols] || 8).to_i
        warp_step = (spec[:warp_step] || 2).to_i
        weft_step = (spec[:weft_step] || 2).to_i
        twill_shift = (spec[:twill_shift] || 1).to_i
        using_default_palette = !spec.key?(:palette)
        palette = spec[:palette] || [
          { name: "ochre", rgb: [200, 140, 60] },
          { name: "umber", rgb: [70, 45, 30] },
          { name: "ivory", rgb: [235, 225, 205] }
        ]
        target_rgb = spec[:target_rgb] || [150, 110, 65]

        ledger.add(
          Epistemic::Claim.new(
            id: "dim_fact",
            statement: "Requested grid #{rows}x#{cols}, warp_step=#{warp_step}, weft_step=#{weft_step}",
            status: :fact,
            validation_state: :verified,
            evidence: ["caller_specification"]
          )
        )

        if using_default_palette
          ledger.add(
            Epistemic::Claim.new(
              id: "default_palette_assumption",
              statement: "Using default 3-swatch mineral palette (ochre, umber, ivory)",
              status: :assumption,
              validation_state: :assumed_unverified,
              assumptions: ["default_mineral_palette"]
            )
          )
        end

        fp = @engine.first_principles.reason(
          problem_spec: {
            domain_tags: %w[weave pattern lattice periodic grid],
            variables: { "warp_step" => warp_step, "weft_step" => weft_step },
            facts: ["warp_step=#{warp_step}", "weft_step=#{weft_step}"],
            assumptions: using_default_palette ? ["default_mineral_palette"] : []
          },
          trace: trace
        )

        @engine.analogical.find_analogy(
          source_domain: "weaving",
          target_domain: "procedural_material",
          structural_features: { warp: "height_ridge", weft: "trough" },
          trace: trace
        )
        @engine.analogical.find_analogy(
          source_domain: "pointillism",
          target_domain: "pigmentation",
          structural_features: { dots: "pigment_cells" },
          trace: trace
        )

        weave = @engine.analogical.weave_matrix(
          rows: rows,
          cols: cols,
          warp_step: warp_step,
          weft_step: weft_step,
          twill_shift: twill_shift
        )

        rgb_grid = Array.new(rows) do |r|
          Array.new(cols) do |c|
            mod = weave[r][c] ? 1.15 : 0.85
            [
              (target_rgb[0] * mod).round.clamp(0, 255),
              (target_rgb[1] * mod).round.clamp(0, 255),
              (target_rgb[2] * mod).round.clamp(0, 255)
            ]
          end
        end

        pigment_map = @engine.analogical.pointillism_pigment_map(rgb_grid: rgb_grid, palette: palette)

        period_terms = [
          { coeff: warp_step, var: "step" },
          { coeff: weft_step, var: "step" },
          { coeff: -weft_step, var: "step" }
        ]
        simplified_period = @engine.simplifier.simplify_linear_terms(terms: period_terms, trace: trace)

        @engine.cross_disciplinary.synthesize(
          problem_title: mat_id,
          lenses: %i[art chemistry engineering mathematics],
          objective: "deterministic_material_tile_generation",
          trace: trace
        )

        passed_names = fp[:invariant_checks].select { |c| c[:passed] }.map { |c| c[:name] }
        ledger.add(
          Epistemic::Claim.new(
            id: "material_ready",
            statement: "Generated #{rows}x#{cols} procedural weave and optical pigment lattice",
            status: :conclusion,
            validation_state: fp[:invariants_hold] ? :verified : :failed,
            evidence: ["weave_matrix", "pointillism_pigment_map", "mathematical_simplifier"],
            assumptions: using_default_palette ? ["default_mineral_palette"] : [],
            checks_passed: passed_names
          )
        )

        {
          material_id: mat_id,
          dimensions: [rows, cols],
          warp_top_ratio: (weave.flatten.count(true).to_f / [rows * cols, 1].max).round(4),
          pigment_counts: pigment_map.flatten.each_with_object(Hash.new(0)) { |cell, h| h[cell[:name]] += 1 },
          simplified_period: simplified_period[:simplified_terms],
          verification_status: fp[:verification_status],
          ledger: ledger.to_h,
          trace: trace.to_h
        }
      end
    end
  end
end
