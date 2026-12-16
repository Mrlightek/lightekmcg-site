# frozen_string_literal: true
require_relative "test_helper"

class TestRetrievalCompose < Minitest::Test
  include Helpers

  def chain_store
    area = area_cap
    paint = mkcap("p.l", [port("a", "area", "m2")], port("p", "paint", "l"), ["div", ["v", "a"], ["v", "cov"]],
                  parameters: { "cov" => { "default" => "10" } }, summary: "paint litres for area")
    mat = mkcap("m.c", [port("q", "paint", "l"), port("pr", "price", "usd")], port("c", "net_cost", "usd"), ["mul", ["v", "q"], ["v", "pr"]])
    vat = mkcap("f.v", [port("n", "net_cost", "usd"), port("r", "vat_rate", "ratio")], port("g", "gross_cost", "usd"), ["mul", ["v", "n"], ["add", ["n", "1"], ["v", "r"]]])
    store_with(area, paint, mat, vat)
  end

  def prob(goal, gunit, givens, **kw)
    Problem.new(goal: { "concept" => goal, "unit" => gunit }, givens: givens.map { |c, u, v| { "concept" => c, "unit" => u, "value" => v } }, **kw)
  end

  def test_exact_adapted_partial_similar
    s = store_with(area_cap)
    idx = Index.new.attach(s)
    r = Retriever.new(s, idx)
    exact = r.find(prob("area", "m2", [%w[length m], %w[width m]])).first
    assert_equal :exact, exact.kind
    adapted = r.find(prob("area", "ft2", [%w[length ft], %w[width ft], %w[colour red]])).first
    assert_equal :adapted, adapted.kind
    partial = r.find(prob("area", "m2", [%w[length m]])).first
    assert_equal :partial, partial.kind
    assert_equal ["width"], partial.missing
    sim = r.find(prob("perimeter", "m", [%w[length m], %w[width m]], tags: %w[area], text: "area of a rectangle")).map(&:kind)
    assert_includes sim, :similar
  end

  def test_solve_with_exact_unit_conversion
    s = store_with(area_cap)
    r = Retriever.new(s, Index.new.attach(s))
    sol = r.solve(prob("area", "ft2", [["length", "ft", "10"], ["width", "ft", "10"]]))
    assert_equal Rational(100), sol.value
    assert_equal :adapted, sol.kind
  end

  def test_preconditions_respected_in_retrieval
    c = vec(mkcap("s.s", [port("w", "weight", "kg")], port("f", "fee", "usd"), ["n", "5"], conditions: [["le", ["v", "w"], ["n", "20"]]]),
            [{ "w" => "1" }, { "w" => "2" }, { "w" => "3" }])
    s = store_with(c)
    r = Retriever.new(s, Index.new.attach(s))
    assert r.solve(prob("fee", "usd", [["weight", "kg", "10"]]))
    assert_nil r.solve(prob("fee", "usd", [["weight", "kg", "50"]]))
  end

  def test_composition_chain_lowest_terms_and_units
    s = chain_store
    comp = Composer.new(s).compose(prob("gross_cost", "usd", [%w[length ft], %w[width m], %w[price usd], %w[vat_rate ratio]]))
    assert_equal 4, comp.used_ids.size
    assert_equal 1, comp.capsule.steps.size + 1, "single reduced expression"
    # exact: ft->m 381/1250, /10 coverage
    v = comp.capsule.run({ "length" => 10, "width" => 4, "price" => 12, "vat_rate" => Rational(1, 5) }).value
    assert_equal Rational(381, 1250) * 10 * 4 / 10 * 12 * Rational(6, 5), v
    # independent plan runner agrees with the inlined polynomial form
    assert comp.capsule.evidence["vectors"].size >= 3
    rep = Validator.new(store: s).validate(comp.capsule)
    assert rep.ok?, rep.reasons.inspect
  end

  def test_parameter_override_in_composition
    s = chain_store
    pr = prob("net_cost", "usd", [%w[length m], %w[width m], %w[price usd]], params: { "cov" => "5" })
    comp = Composer.new(s).compose(pr)
    v = comp.capsule.run({ "length" => 5, "width" => 4, "price" => 5 }).value
    assert_equal Rational(20, 5) * 5, v
  end

  def test_cheapest_derivation_is_chosen
    area = area_cap
    cheap = mkcap("c.p", [port("a", "area", "m2")], port("p", "paint", "l"), ["div", ["v", "a"], ["n", "10"]])
    dear = mkcap("d.p", [port("a", "area", "m2")], port("p", "paint", "l"),
                 ["add", ["div", ["v", "a"], ["n", "10"]], ["sub", ["mul", ["v", "a"], ["v", "a"]], ["mul", ["v", "a"], ["v", "a"]]]])
    s = store_with(area, cheap, dear)
    comp = Composer.new(s).compose(prob("paint", "l", [%w[length m], %w[width m]]))
    assert_includes comp.used_ids, cheap.id
    refute_includes comp.used_ids, dear.id
  end

  def test_guard_chain_for_conditional_alternatives
    small = vec(mkcap("s.a", [port("w", "weight", "kg")], port("f", "fee", "usd"), ["n", "5"], conditions: [["le", ["v", "w"], ["n", "20"]]]),
                [{ "w" => "1" }, { "w" => "2" }, { "w" => "3" }])
    heavy = vec(mkcap("s.b", [port("w", "weight", "kg")], port("f", "fee", "usd"), ["add", ["n", "5"], ["mul", ["n", "3/4"], ["sub", ["v", "w"], ["n", "20"]]]],
                      conditions: [["gt", ["v", "w"], ["n", "20"]]]), [{ "w" => "21" }, { "w" => "40" }, { "w" => "100" }])
    s = store_with(small, heavy)
    comp = Composer.new(s).compose(prob("fee", "usd", [%w[weight kg]]))
    assert_equal 5, comp.capsule.run({ "weight" => 10 }).value
    assert_equal Rational(55, 2), comp.capsule.run({ "weight" => 50 }).value
    assert_equal "if", comp.capsule.result_expr[0]
    assert Validator.new(store: s).validate(comp.capsule).ok?
  end

  def test_unsolvable_and_hoisted_preconditions
    s = chain_store
    assert_raises(Unsolvable) { Composer.new(s).compose(prob("gross_cost", "usd", [%w[length m]])) }
    cond = vec(mkcap("c.q", [port("x", "length", "m")], port("y", "root", "m"), ["sqrt", ["v", "x"]], conditions: [["ge", ["v", "x"], ["n", "0"]]]),
               [{ "x" => "4" }, { "x" => "9" }, { "x" => "16" }])
    comp = Composer.new(store_with(cond)).compose(prob("root", "m", [%w[length m]]))
    refute_empty comp.capsule.conditions
  end
end
