# frozen_string_literal: true
require_relative "test_helper"

class TestScenario < Minitest::Test
  include Helpers

  def test_three_instances_discover_share_and_benefit
    central, w = world
    area, = Scenario.discover_alpha(w[:alpha])
    Scenario.discover_bravo(w[:bravo])
    _, _, _, learned_at = Scenario.discover_charlie(w[:charlie])
    assert_equal "learned.area", area.lineage
    assert_equal 48, learned_at, "trip_cost needed more data: failed at 24 samples, learned at 48"
    # before sharing nobody can solve cross-domain goals
    goal = Problem.new(goal: { "concept" => "gross_cost", "unit" => "usd" },
                       givens: [["length", "m", "5"], ["width", "m", "4"], ["price", "usd", "12"], ["vat_rate", "ratio", "1/5"]].map { |c, u, v| { "concept" => c, "unit" => u, "value" => v } })
    assert_equal :unsolved, w[:bravo].solve(goal).strategy
    res = Scenario.share(central, w, [[:alpha, "learned.area"], [:alpha, "paint.litres"], [:bravo, "fin.vat"], [:bravo, "fin.compound"], [:bravo, "fin.loan_payment"],
                                      [:charlie, "log.area"], [:charlie, "learned.net_cost"], [:charlie, "learned.trip_cost"], [:charlie, "log.ship_small"], [:charlie, "log.ship_heavy"]])
    assert_equal 9, res.count { |_, _, r| r.published? }
    assert_equal :duplicate, res.find { |_, l, _| l == "log.area" }[2].status
    Scenario.sync_all(central, w)
    roots = w.values.map { |i| i.store.state_root(i.central_active) }.uniq
    assert_equal [central.store.state_root], roots, "all three instances converge on the central state"
    # alpha benefits from charlie's net_cost + bravo's nothing; with feet
    ft = Problem.new(goal: { "concept" => "net_cost", "unit" => "usd" },
                     givens: [["length", "ft", "10"], ["width", "ft", "10"], ["price", "usd", "12"]].map { |c, u, v| { "concept" => c, "unit" => u, "value" => v } })
    o = w[:alpha].solve(ft)
    assert_equal :compose, o.strategy
    assert_in_delta 11.1483648, o.value.to_f, 1e-9
    # bravo benefits from alpha (area, paint) + charlie (cost) + own vat
    o = w[:bravo].solve(goal)
    assert_in_delta 24.2, o.value.to_f, 1e-9, "everyone is currently using the published (wrong) v1 of the VAT rule"
    v2 = Scenario.corrected_vat
    old = w[:bravo].store.active.find { |c| c.output["concept"] == "gross_cost" && c.dependencies.empty? && c.lineage == "fin.vat" }
    assert_equal :superseded, w[:bravo].acquisition.evolve(old.id, v2).status
    w[:bravo].store.seed_outcomes(v2.id, n: 6, ok: 6)
    w[:bravo].authorize_sharing(v2.id, by: "steward")
    assert w[:bravo].submit_to(central, v2.id).published?
    Scenario.sync_all(central, w)
    o = w[:bravo].solve(goal)
    refute_equal :memo, o.strategy, "stale memo and stale composite are invalidated by the supersession"
    assert_in_delta 28.8, o.value.to_f, 1e-9
    # charlie benefits from alpha's paint_litres
    pl = Problem.new(goal: { "concept" => "paint", "unit" => "l" }, givens: [["length", "m", "5"], ["width", "m", "4"]].map { |c, u, v| { "concept" => c, "unit" => u, "value" => v } })
    assert_equal 2, w[:charlie].solve(pl).value
    # charlie's trip cost learned from data; alpha reuses it
    trip = Problem.new(goal: { "concept" => "trip_cost", "unit" => "usd" },
                       givens: [["distance", "km", "300"], ["consumption", "l", "8"], ["fuel_price", "usd", "3/2"]].map { |c, u, v| { "concept" => c, "unit" => u, "value" => v } })
    assert_equal 36, w[:alpha].solve(trip).value
  end

  def test_attack_gallery_all_rejected_with_expected_class
    central, w = world
    Scenario.discover_alpha(w[:alpha])
    Scenario.share(central, w, [[:alpha, "learned.area"]])
    before = central.ledger.entries.size
    rows = Scenario.attack_gallery(central)
    assert_operator rows.size, :>=, 30
    rows.each { |label, expect, res| assert res.rejected? && res.classes.include?(expect), "#{label}: wanted #{expect}, got #{res}" }
    assert_operator central.ledger.entries.size, :<=, before + 1, "only the single legitimate submission (replay original) was published"
    %i[invalid malicious unauthorized confidential].each { |k| assert rows.any? { |_, e, _| e == k }, "covers #{k}" }
  end
end

class FakeRedis
  def initialize = @h = {}
  def get(k) = @h[k]
  def set(k, v, ex: nil) = @h[k] = v
end

class TestAdapters < Minitest::Test
  include Helpers

  def test_redis_cache_adapter_drives_optimizer_memo
    redis = FakeRedis.new
    i = Instance.new("r", central_descriptor: Central.new.public_descriptor, cache: Adapters::RedisCache.new(redis))
    prob = Scenario.area_problem.with_values("length" => "3", "width" => "5")
    calc = ->(v) { v["length"] * v["width"] }
    assert_equal :calculate, i.solve(prob, calculator: calc).strategy
    assert_equal 1, redis.instance_variable_get(:@h).size
    o = i.solve(prob, calculator: calc)
    assert_equal :memo, o.strategy
    assert_equal 15, o.value
  end

  def test_sidekiq_jobs_run_without_sidekiq
    central, w = world
    Scenario.discover_alpha(w[:alpha])
    cap = w[:alpha].store.active.find { |c| c.lineage == "learned.area" }
    w[:alpha].authorize_sharing(cap.id, by: "s")
    Adapters::Registry.instance = w[:alpha]
    Adapters::Registry.central = central
    assert_match(/published/, Adapters::SubmitJob.new.perform(cap.id))
    Adapters::Registry.instance = w[:bravo]
    assert_equal 1, Adapters::SyncJob.new.perform
  end
end
