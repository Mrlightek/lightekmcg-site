# frozen_string_literal: true

module LightekReasoning
  module Algorithms
    # 3. Analogical Reasoning:
    # Transfers structural and relational mechanisms across disciplines.
    # Includes concrete bridges for stippling -> computational geometry,
    # pointillism -> pigmentation maps (via optical spatial pair mixing),
    # and textile weaving -> procedural materials.
    class AnalogicalReasoner
      ANALOGY_CATALOG = {
        stippling_to_geometry: {
          source_discipline: "art_stippling",
          target_discipline: "computational_geometry",
          structural_mapping: {
            "ink_dot_density" => "local_point_sampling_density_or_voronoi_cell_weight",
            "dot_spacing" => "spatial_discretization_step_or_mesh_refinement",
            "tonal_darkness" => "scalar_field_magnitude_or_curvature_weight"
          },
          transferable_mechanism: :density_weighted_point_sampling
        },
        pointillism_to_pigmentation: {
          source_discipline: "art_pointillism",
          target_discipline: "color_and_pigmentation_mapping",
          structural_mapping: {
            "adjacent_pure_color_dots" => "discrete_primary_pigment_lattice_cells",
            "optical_mixture_at_viewing_distance" => "spatial_average_0.5*(C_even+C_odd)_minimizing_target_error",
            "dot_size_and_spacing" => "chromatic_resolution_and_frequency_band"
          },
          transferable_mechanism: :optical_pair_dither_blending
        },
        weaving_to_procedural_material: {
          source_discipline: "textile_weaving",
          target_discipline: "procedural_material_construction",
          structural_mapping: {
            "warp_threads_vertical" => "column_strand_array_u",
            "weft_threads_horizontal" => "row_strand_array_v",
            "over_under_interlace_pattern" => "binary_or_phase_height_and_roughness_mask"
          },
          transferable_mechanism: :interlaced_warp_weft_field
        }
      }.freeze

      def find_analogy(source_domain:, target_domain:, structural_features: {}, trace: nil)
        t0 = Process.clock_gettime(Process::CLOCK_MONOTONIC)

        key = match_catalog_key(source_domain, target_domain)
        entry = if key
                  ANALOGY_CATALOG[key]
                else
                  build_custom_analogy(source_domain, target_domain, structural_features)
                end

        elapsed_ms = ((Process.clock_gettime(Process::CLOCK_MONOTONIC) - t0) * 1000.0).round(4)

        result = {
          analogy_id: key || :custom_structural_analogy,
          source_domain: source_domain.to_s,
          target_domain: target_domain.to_s,
          structural_mapping: entry[:structural_mapping],
          transferable_mechanism: entry[:transferable_mechanism],
          caveats: [
            "structural_similarity_is_a_hypothesis_until_validated_on_target_domain_constraints"
          ]
        }

        trace&.record(
          algorithm: "analogical_reasoning",
          inputs: {
            source_domain: source_domain.to_s,
            target_domain: target_domain.to_s,
            feature_keys: structural_features.keys.map(&:to_s).sort
          },
          rules_applied: [
            "map_relational_roles_across_domains",
            "preserve_structural_isomorphism_without_assuming_identity"
          ],
          calculations: {
            mapped_relations_count: entry[:structural_mapping].length
          },
          assumptions_used: [
            "target_domain_obeys_analogous_structural_relations_under_mapped_variables"
          ],
          decision: {
            analogy_id: result[:analogy_id],
            mechanism: entry[:transferable_mechanism]
          },
          validation_result: {
            valid: !entry[:structural_mapping].empty?,
            checks: [{ name: "non_empty_mapping", passed: !entry[:structural_mapping].empty? }]
          },
          metrics: { elapsed_ms: elapsed_ms, operations: entry[:structural_mapping].length }
        )

        result
      end

      # Generates deterministic stipple coordinates from a 2D scalar intensity grid [rows][cols] (values in [0.0, 1.0]).
      def stipple_points(intensity_grid:, max_points: 200, threshold: 0.25)
        rows = intensity_grid.length
        return [] if rows.zero?

        cols = intensity_grid[0].length
        return [] if cols.zero?

        candidates = []
        (0...rows).each do |r|
          (0...cols).each do |c|
            val = intensity_grid[r][c].to_f
            next if val < threshold

            x = (c + 0.5) / cols.to_f
            y = (r + 0.5) / rows.to_f
            candidates << { x: x.round(5), y: y.round(5), weight: val.round(5), row: r, col: c }
          end
        end

        candidates.sort_by! { |p| [-p[:weight], p[:y], p[:x]] }
        candidates.first(max_points)
      end

      # Generates a pointillist pigment map from an RGB grid [rows][cols] using optical
      # checkerboard mixing: selects the optimal swatch pair (S_even, S_odd) whose spatial
      # optical average 0.5 * (S_even + S_odd) (with slight diversity reward when blending
      # intermediate hues) best approximates the target RGB color.
      def pointillism_pigment_map(rgb_grid:, palette:, optical_diversity_weight: 0.02)
        rows = rgb_grid.length
        return [] if rows.zero?

        cols = rgb_grid[0].length
        return [] if cols.zero?
        raise ArgumentError, "Palette must contain at least 1 swatch" if palette.empty?

        # Precompute all ordered swatch pairs (s1, s2) and their optical midpoint color.
        pairs = []
        palette.each_with_index do |s1, i|
          palette.each_with_index do |s2, j|
            c1 = s1[:rgb]
            c2 = s2[:rgb]
            mix_r = 0.5 * (c1[0].to_f + c2[0].to_f)
            mix_g = 0.5 * (c1[1].to_f + c2[1].to_f)
            mix_b = 0.5 * (c1[2].to_f + c2[2].to_f)
            pair_spread = (c1[0].to_f - c2[0].to_f)**2 + (c1[1].to_f - c2[1].to_f)**2 + (c1[2].to_f - c2[2].to_f)**2
            pairs << {
              s_even: s1,
              s_odd: s2,
              mix: [mix_r, mix_g, mix_b],
              spread: pair_spread,
              order_tie: [i, j]
            }
          end
        end

        (0...rows).map do |r|
          (0...cols).map do |c|
            px = rgb_grid[r][c]
            pr, pg, pb = px[0].to_f, px[1].to_f, px[2].to_f

            best_pair = pairs.min_by do |pair|
              mr, mg, mb = pair[:mix]
              err_sq = (pr - mr)**2 + (pg - mg)**2 + (pb - mb)**2
              # Reward distinct complementary/adjacent dots when they achieve equivalent optical average
              objective = err_sq - optical_diversity_weight * Math.sqrt(pair[:spread])
              [objective.round(8), pair[:order_tie]]
            end

            chosen = ((r + c) % 2).zero? ? best_pair[:s_even] : best_pair[:s_odd]
            {
              name: chosen[:name],
              rgb: chosen[:rgb],
              optical_mix_rgb: best_pair[:mix].map { |v| v.round(2) },
              pair_names: [best_pair[:s_even][:name], best_pair[:s_odd][:name]],
              cell: [r, c]
            }
          end
        end
      end

      # Generates a deterministic weave pattern matrix (true = warp on top, false = weft on top).
      def weave_matrix(rows:, cols:, warp_step: 2, weft_step: 2, twill_shift: 1)
        (0...rows).map do |r|
          (0...cols).map do |c|
            phase = (c + r * twill_shift) % (warp_step + weft_step)
            phase < warp_step
          end
        end
      end

      private

      def match_catalog_key(src, dst)
        s = src.to_s.downcase
        d = dst.to_s.downcase
        return :stippling_to_geometry if s.include?("stippl") || d.include?("geometry")
        return :pointillism_to_pigmentation if s.include?("pointill") || d.include?("pigment")
        return :weaving_to_procedural_material if s.include?("weav") || d.include?("material")

        nil
      end

      def build_custom_analogy(src, dst, features)
        mapping = {}
        features.each do |k, v|
          mapping["#{src}.#{k}"] = "#{dst}.#{v}"
        end
        if mapping.empty?
          mapping["#{src}.structure"] = "#{dst}.corresponding_structure"
        end
        {
          structural_mapping: mapping,
          transferable_mechanism: :"#{src}_to_#{dst}_transfer"
        }
      end
    end
  end
end
