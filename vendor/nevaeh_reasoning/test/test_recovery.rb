require 'minitest/autorun'
require_relative '../lib/nevaeh'
class TestRecovery < Minitest::Test
  def test_derived_grid
    out = LightekReasoning::Engine.new.solve_structured_problem(knowns: {total_width: 960, columns: 12, gutter_width: 16}, unknowns: ['computed_col_w'], invariants: [{lhs: 'computed_col_w', rhs: 65.33333333}])
    assert_equal :derived, out[:planning][:plan_source]
    assert_equal :verified, out[:status]
    assert_in_delta 65.33333333, out[:execution][:final_state]['computed_col_w'], 0.00001
  end
  def test_missing_operand
    out = LightekReasoning::Engine.new.solve_structured_problem(invariants: [{lhs: 'missing', rhs: 0}])
    assert_equal :unverified, out[:status]
    refute out[:verification][:invariants_hold]
  end
  def test_invalid_number
    out = LightekReasoning::ExecutionRegistry.new.execute_plan(steps: [{op: 'linear_balance', params: {input: 'bad', output: 0}}])
    refute out[:all_steps_succeeded]
  end
end
