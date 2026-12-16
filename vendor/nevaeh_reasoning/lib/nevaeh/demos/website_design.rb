# frozen_string_literal: true

require_relative "../../nevaeh"

module LightekReasoning
  module Demos
    # Demonstrates responsive website layout & typography sizing under viewport
    # and legibility constraints, rejecting or mathematically resolving impossible
    # grid constraints rather than emitting negative column widths.
    class WebsiteDesign
      def initialize(engine = LightekReasoning::Engine.new)
        @engine = engine
      end

      def design(spec:)
        site_id = spec[:site_id] || "web_layout"
        trace = @engine.new_trace(site_id)
        ledger = @engine.new_ledger

        viewport_px = (spec[:viewport_width_px] || 1280).to_f
        base_font_px = (spec[:base_font_px] || 16.0).to_f
        ratio = (spec[:type_scale_ratio] || 1.25).to_f
        requested_columns = (spec[:columns] || 12).to_i
        gutter_px = (spec[:gutter_px] || 16.0).to_f
        min_col_width_px = (spec[:min_column_width_px] || 24.0).to_f
        resolution_mode = (spec[:resolution_mode] || :strict).to_sym # :strict or :adaptive_columns

        # Record established inputs as facts; modeling choices as assumptions.
        ledger.add(
          Epistemic::Claim.new(
            id: "viewport_fact",
            statement: "Input viewport=#{viewport_px}px, requested_columns=#{requested_columns}, gutter=#{gutter_px}px",
            status: :fact,
            evidence: ["caller_specification"]
          )
        )
        ledger.add(
          Epistemic::Claim.new(
            id: "typographic_scale_assumption",
            statement: "Modular typographic ratio=#{ratio}, minimum legible column width=#{min_col_width_px}px",
            status: :assumption,
            assumptions: ["modular_scale_ratio=#{ratio}", "min_column_width_px=#{min_col_width_px}"]
          )
        )

        # Basic domain sanity checks
        if viewport_px <= 0.0 || requested_columns < 1 || gutter_px < 0.0 || min_col_width_px <= 0.0
          ledger.add(
            Epistemic::Claim.new(
              id: "invalid_input_bounds",
              statement: "Non-positive viewport, column count, or negative gutter is mathematically invalid",
              status: :conclusion,
              validation_state: :failed,
              checks_failed: ["positive_domain_parameters"]
            )
          )
          return {
            site_id: site_id,
            status: :infeasible_constraints,
            reason: "Viewport width, columns, and min_column_width must be positive; gutter must be >= 0",
            ledger: ledger.to_h,
            trace: trace.to_h
          }
        end

        @engine.decomposer.decompose(
          problem: {
            knowns: {
              viewport_px: viewport_px,
              base_font_px: base_font_px,
              requested_columns: requested_columns,
              gutter_px: gutter_px,
              min_column_width_px: min_col_width_px
            },
            unknowns: %w[effective_columns column_width_px h1_font_px body_line_height_px],
            constraints: [
              { id: "partition_conservation", vars: %w[viewport_px effective_columns gutter_px column_width_px] },
              { id: "min_column_width", vars: %w[column_width_px min_column_width_px] }
            ],
            relations: [
              { id: "grid_equation", vars: %w[viewport_px effective_columns gutter_px column_width_px] },
              { id: "type_scale", vars: %w[base_font_px h1_font_px body_line_height_px] }
            ]
          },
          trace: trace
        )

        # Check feasibility of requested_columns via executable FirstPrinciplesReasoner
        fp_initial = @engine.first_principles.reason(
          problem_spec: {
            domain_tags: %w[layout grid viewport column width],
            variables: {
              "total_width" => viewport_px,
              "columns" => requested_columns,
              "gutter_width" => gutter_px,
              "min_column_width" => min_col_width_px
            },
            facts: ["viewport_px=#{viewport_px}", "gutter_px=#{gutter_px}"],
            assumptions: ["min_column_width_px=#{min_col_width_px}"]
          },
          trace: trace
        )

        effective_columns = requested_columns
        resolution_applied = nil

        unless fp_initial[:invariants_hold]
          if resolution_mode == :adaptive_columns
            # Solve N * W_min + (N - 1) * G <= W  =>  N <= (W + G) / (W_min + G)
            max_feasible_cols = ((viewport_px + gutter_px) / (min_col_width_px + gutter_px)).floor
            if max_feasible_cols < 1
              ledger.add(
                Epistemic::Claim.new(
                  id: "unresolvable_viewport",
                  statement: "Viewport #{viewport_px}px cannot fit even 1 column of #{min_col_width_px}px",
                  status: :conclusion,
                  validation_state: :failed,
                  checks_failed: ["min_single_column_fit"]
                )
              )
              return {
                site_id: site_id,
                status: :infeasible_constraints,
                reason: "Viewport #{viewport_px}px is smaller than minimum single-column width #{min_col_width_px}px",
                ledger: ledger.to_h,
                trace: trace.to_h
              }
            end

            effective_columns = max_feasible_cols
            resolution_applied = "reduced_columns_from_#{requested_columns}_to_#{effective_columns}_to_satisfy_min_width"

            # Re-verify resolved configuration with FirstPrinciplesReasoner
            @engine.first_principles.reason(
              problem_spec: {
                domain_tags: %w[layout grid viewport column width],
                variables: {
                  "total_width" => viewport_px,
                  "columns" => effective_columns,
                  "gutter_width" => gutter_px,
                  "min_column_width" => min_col_width_px
                },
                facts: ["viewport_px=#{viewport_px}", "resolved_columns=#{effective_columns}"],
                assumptions: ["min_column_width_px=#{min_col_width_px}"]
              },
              trace: trace
            )
          else
            raw_col_w = ((viewport_px - gutter_px * (requested_columns - 1)) / requested_columns.to_f).round(4)
            ledger.add(
              Epistemic::Claim.new(
                id: "infeasible_grid_conclusion",
                statement: "Rejected infeasible grid: #{requested_columns} columns with #{gutter_px}px gutters in #{viewport_px}px yields #{raw_col_w}px (< #{min_col_width_px}px)",
                status: :conclusion,
                validation_state: :failed,
                evidence: ["spatial_grid_partition_conservation"],
                checks_failed: ["positive_column_budget"]
              )
            )
            return {
              site_id: site_id,
              status: :infeasible_constraints,
              reason: "Impossible grid constraints: column width #{raw_col_w}px violates minimum #{min_col_width_px}px",
              computed_raw_column_width_px: raw_col_w,
              ledger: ledger.to_h,
              trace: trace.to_h
            }
          end
        end

        col_width = ((viewport_px - gutter_px * (effective_columns - 1)) / effective_columns.to_f).round(4)
        h1_px = (base_font_px * (ratio**3)).round(2)
        body_line_px = (base_font_px * 1.5).round(2)

        ledger.add(
          Epistemic::Claim.new(
            id: "layout_spec_conclusion",
            statement: "Verified layout: columns=#{effective_columns}, col_width=#{col_width}px, h1=#{h1_px}px, line_height=#{body_line_px}px",
            status: :conclusion,
            validation_state: :verified,
            evidence: ["spatial_grid_partition_conservation", "problem_decomposition"],
            assumptions: ["modular_scale_ratio=#{ratio}", "min_column_width_px=#{min_col_width_px}"],
            checks_passed: ["positive_column_budget", "partition_conservation"]
          )
        )

        {
          site_id: site_id,
          status: :solved,
          viewport_width_px: viewport_px,
          requested_columns: requested_columns,
          columns: effective_columns,
          resolution_applied: resolution_applied,
          column_width_px: col_width,
          h1_font_px: h1_px,
          body_line_height_px: body_line_px,
          ledger: ledger.to_h,
          trace: trace.to_h
        }
      end
    end
  end
end
