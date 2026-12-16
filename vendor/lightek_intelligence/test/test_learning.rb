# frozen_string_literal: true
require_relative "test_helper"

class TestLearning < Minitest::Test
  include Helpers

  def samples(n, rng = Random.new(5))
    Array.new(n) do
      d = rng.rand(1..90); c = Rational(rng.rand(30..120), 10); p = Rational(rng.rand(100..220), 100)
      { "in" => { "d" => d.to_s, "c" => c.to_s, "p" => p.to_s }, "out" => (d * c * p / 100).to_s }
    end
  end

  def test_exact_discovery_and_occam_order
    f = Discoverer.fit(%w[d c p], samples(40))
    assert_equal 3, f.degree
    assert_equal Canon.json(["mul", ["n", "1/100"], ["v", "c"], ["v", "d"], ["v", "p"]]), Canon.json(f.expr)
    assert_equal %w[poly_fit_deg0 poly_fit_deg1 poly_fit_deg2], f.failures.map { |x| x["approach"] }
  end

  def test_failure_on_non_polynomial_and_on_too_few_samples
    ss = (1..40).map { |i| { "in" => { "x" => i.to_s }, "out" => Rational(1, i).to_s } }
    f = Discoverer.fit(%w[x], ss, max_degree: 3)
    assert_nil f.poly
    assert f.failures.all? { |x| x["reason"] == "inconsistent" || x["reason"] =~ /held-out/ }
    g = Discoverer.fit(%w[d c p], samples(10))
    assert_nil g.poly
    assert_match(/insufficient/, g.failures.last["reason"])
  end

  def test_noisy_discovery_with_tolerance
    rng = Random.new(9)
    ss = (1..60).map do |i|
      x = Rational(i, 3)
      noise = Rational(rng.rand(-5..5), 1000)
      { "in" => { "x" => x.to_s }, "out" => (2 * x + 3 + noise).to_s }
    end
    f = Discoverer.fit(%w[x], ss, max_degree: 2, tolerance: Rational(1, 100))
    refute_nil f.poly
    assert_equal 1, f.degree
    assert_equal Rational(2), f.poly.terms[[["v:x", 1]]]
    assert_equal Rational(3), f.poly.terms[Poly::ONE]
  end

  def test_acquisition_records_failures_and_retries_with_more_data
    s = Store.new
    inst = Instance.new("t", central_descriptor: Central.new.public_descriptor, learn_min: 24)
    prob = Problem.new(goal: { "concept" => "trip_cost", "unit" => "usd" },
                       givens: %w[d c p].map { |n| { "concept" => n, "unit" => "" } })
    samples(24).each { |o| inst.acquisition.observe(prob, o["in"].transform_values { |v| Rational(v) }, o["out"]) }
    out = inst.auto_learn(prob)
    assert_equal :failed, out.status
    assert inst.store.failures.any? { |f| f["reason"] =~ /insufficient/ }
    assert_equal :skipped, inst.auto_learn(prob).status, "does not retry without new data"
    samples(30, Random.new(77)).each { |o| inst.acquisition.observe(prob, o["in"].transform_values { |v| Rational(v) }, o["out"]) }
    assert_equal :learned, inst.auto_learn(prob).status
    assert s
  end

  def test_correction_supersedes_only_when_proven
    inst = Instance.new("t", central_descriptor: Central.new.public_descriptor)
    v1 = Scenario.discover_bravo(inst)[0]
    bad = Scenario.corrected_vat.with("evidence" => Scenario.corrected_vat.evidence.merge("corrections" => []))
    out = inst.acquisition.evolve(v1.id, bad)
    assert_equal :rejected, out.status
    assert_match(/without proof/, out.details)
    out = inst.acquisition.evolve(v1.id, Scenario.corrected_vat)
    assert_equal :superseded, out.status
    assert_equal 2, inst.store.history("fin.vat").size
    inst.store.rollback("fin.vat")
    assert_equal v1.id, inst.store.active_id_for("fin.vat")
  end
end

class TestDedup < Minitest::Test
  include Helpers

  def setup
    @s = store_with(area_cap)
    @d = Dedup.new(@s).attach
  end

  def test_identical_and_structural
    assert_equal :identical, @d.find(area_cap).kind
    alt = vec(mkcap("x.a", [port("p", "length", "m"), port("q", "width", "m")], port("o", "area", "m2"),
                    ["div", ["sub", ["pow", ["add", ["v", "p"], ["v", "q"]], ["n", "2"]], ["pow", ["sub", ["v", "p"], ["v", "q"]], ["n", "2"]]], ["n", "4"]]),
              [{ "p" => "3", "q" => "4" }, { "p" => "5", "q" => "2" }, { "p" => "1", "q" => "1" }])
    assert_equal :structural, @d.find(alt).kind
  end

  def test_behavioural_with_different_algebra_and_permuted_inputs
    # |l| computed as sqrt(l*l): not ring-equivalent (so not structural) but identical on the domain
    alt = mkcap("x.b", [port("h", "width", "m"), port("b", "length", "m")], port("o", "area", "m2"),
                ["mul", ["sqrt", ["mul", ["v", "b"], ["v", "b"]]], ["v", "h"]])
    hit = @d.find(alt)
    assert_equal :behavioral, hit&.kind
    assert_equal [1, 0], hit.perm
    nonsym = store_with(mkcap("n.a", [port("a", "u1", "m"), port("b", "u2", "m")], port("o", "r", "m"), ["sub", ["v", "a"], ["mul", ["n", "2"], ["v", "b"]]]))
    d2 = Dedup.new(nonsym).attach
    swapped = mkcap("n.b", [port("q", "u2", "m"), port("p", "u1", "m")], port("o", "r", "m"), ["sub", ["mul", ["v", "p"], ["n", "1"]], ["mul", ["n", "2"], ["v", "q"]]])
    assert_equal :structural, d2.find(swapped).kind, "input order and local names do not matter"
    alias_named = mkcap("n.c", [port("a", "k1", "m"), port("b", "k2", "m")], port("o", "r", "m"), ["sub", ["v", "a"], ["mul", ["n", "2"], ["v", "b"]]])
    assert_nil d2.find(alias_named), "different input concepts are never guessed to be aliases"
  end

  def test_different_functions_and_different_domains_are_not_duplicates
    other = mkcap("x.c", [port("l", "length", "m"), port("w", "width", "m")], port("o", "area", "m2"), ["add", ["v", "l"], ["v", "w"]])
    assert_nil @d.find(other)
    other_meaning = mkcap("x.e", [port("l", "length", "m"), port("w", "width", "m")], port("o", "surface_tension", "m2"), ["mul", ["v", "l"], ["v", "w"]])
    assert_nil @d.find(other_meaning), "same maths but a different output concept is different knowledge"
    narrower = mkcap("x.d", [port("l", "length", "m"), port("w", "width", "m")], port("o", "area", "m2"), ["mul", ["v", "l"], ["v", "w"]],
                     conditions: [["gt", ["v", "l"], ["n", "30"]]])
    assert_nil @d.find(narrower)
  end
end
