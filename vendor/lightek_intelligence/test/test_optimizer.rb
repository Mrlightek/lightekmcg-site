# frozen_string_literal: true
require_relative "test_helper"

class TestOptimizer < Minitest::Test
  include Helpers

  def inst = Instance.new("opt", central_descriptor: Central.new.public_descriptor, learn_min: 24)

  def test_ratio_rule_minimises_expected_cost
    rng = Random.new(3)
    50.times do
      strategies = Array.new(5) { [rng.rand(1..100).to_f, rng.rand(1..99) / 100.0] }
      best = strategies.permutation.map { |perm| Optimizer.expected_cost(perm) }.min
      ratio = Optimizer.expected_cost(strategies.sort_by { |c, p| c / p })
      assert_in_delta best, ratio, 1e-9
    end
  end

  def test_calculate_then_learn_then_retrieve_then_memo
    i = inst
    prob = Scenario.area_problem
    rng = Random.new(1)
    calc = ->(v) { v["length"] * v["width"] }
    log = Array.new(26) do
      vals = { "length" => rng.rand(1..50).to_s, "width" => rng.rand(1..50).to_s }
      o = i.solve(prob.with_values(vals), calculator: calc, calc_cost: 40)
      [o.strategy, o.ops]
    end
    assert_equal :calculate, log.first[0]
    assert_equal :retrieve, log.last[0], "after 24 observations the discovered formula is retrieved"
    assert_operator log.last[1], :<, 12
    assert_operator log.first[1], :>=, 40
    again = i.solve(prob.with_values("length" => "3", "width" => "4"), calculator: calc)
    memo = i.solve(prob.with_values("length" => "3", "width" => "4"), calculator: calc)
    assert_equal :memo, memo.strategy
    assert_equal 1, memo.ops
    assert_equal 12, memo.value
    assert_equal 12, again.value
  end

  def test_calculate_is_chosen_when_no_knowledge_and_unsolved_without_calculator
    i = inst
    prob = Scenario.area_problem.with_values("length" => "2", "width" => "3")
    assert_equal :unsolved, i.solve(prob).strategy
    assert_equal :calculate, i.solve(prob, calculator: ->(v) { v["length"] * v["width"] }).strategy
  end

  def test_compose_is_persisted_so_second_request_is_retrieval
    central, w = world
    Scenario.discover_alpha(w[:alpha]); Scenario.discover_bravo(w[:bravo]); Scenario.discover_charlie(w[:charlie])
    v1 = w[:bravo].store.active.find { |c| c.lineage == "fin.vat" }
    w[:bravo].acquisition.evolve(v1.id, Scenario.corrected_vat)
    w[:bravo].store.seed_outcomes(Scenario.corrected_vat.id, n: 6, ok: 6)
    Scenario.share(central, w, [[:alpha, "learned.area"], [:alpha, "paint.litres"], [:bravo, "fin.vat"], [:charlie, "learned.net_cost"]])
    Scenario.sync_all(central, w)
    pr = Problem.new(goal: { "concept" => "gross_cost", "unit" => "usd" },
                     givens: [["length", "m", "5"], ["width", "m", "4"], ["price", "usd", "12"], ["vat_rate", "ratio", "1/5"]].map { |c, u, v| { "concept" => c, "unit" => u, "value" => v } })
    first = w[:bravo].solve(pr)
    assert_equal :compose, first.strategy
    assert_in_delta 28.8, first.value.to_f, 1e-9
    second = w[:bravo].solve(pr.with_values("length" => "6", "width" => "4", "price" => "12", "vat_rate" => "1/5"))
    assert_equal :retrieve, second.strategy
    assert_operator second.ops, :<, first.ops
  end
end
