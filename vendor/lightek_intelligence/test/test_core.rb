# frozen_string_literal: true
require_relative "test_helper"
require "tmpdir"

class TestCore < Minitest::Test
  include Helpers

  def canon(expr, ins = %w[x y z]) = mkcap("t.c", ins.map { |n| port(n) }, port("o"), expr).canonical.expr

  def test_ring_identities_share_one_normal_form
    a = canon(["pow", ["add", ["v", "x"], ["v", "y"]], ["n", "2"]])
    b = canon(["add", ["pow", ["v", "x"], ["n", "2"]], ["mul", ["n", "2"], ["v", "x"], ["v", "y"]], ["pow", ["v", "y"], ["n", "2"]]])
    assert_equal a, b
  end

  def test_cancellation_and_constant_folding
    assert_equal canon(["v", "x"]), canon(["div", ["mul", ["v", "x"], ["v", "y"]], ["v", "y"]])
    assert_equal canon(["n", "5"]), canon(["add", ["n", "2"], ["mul", ["n", "3"], ["n", "1"]]])
    assert_equal canon(["n", "0"]), canon(["sub", ["v", "x"], ["v", "x"]])
    assert_equal ["n", "1/4"], canon(["div", ["n", "1"], ["n", "4"]])
  end

  def test_comparison_and_boolean_normal_forms
    a = canon(["lt", ["v", "x"], ["v", "y"]])
    b = canon(["gt", ["v", "y"], ["v", "x"]])
    c = canon(["not", ["ge", ["v", "x"], ["v", "y"]]])
    assert_equal a, b
    assert_equal a, c
    assert_equal canon(["and", ["lt", ["v", "x"], ["n", "1"]], ["lt", ["v", "y"], ["n", "1"]]]),
                 canon(["and", ["lt", ["v", "y"], ["n", "1"]], ["lt", ["v", "x"], ["n", "1"]]])
  end

  def test_evaluator_exactness_and_laziness
    c = mkcap("t.e", [port("x")], port("o"), ["if", ["eq", ["v", "x"], ["n", "0"]], ["n", "0"], ["div", ["n", "1"], ["v", "x"]]])
    assert_equal 0, c.run({ "x" => 0 }).value
    assert_equal Rational(1, 3), c.run({ "x" => 3 }).value
    sq = mkcap("t.s", [port("x")], port("o"), ["sqrt", ["v", "x"]])
    assert_equal Rational(3, 2), sq.run({ "x" => Rational(9, 4) }).value
    assert_in_delta Math.sqrt(2), sq.run({ "x" => 2 }).value, 1e-12
  end

  def test_evaluator_guards
    div0 = mkcap("t.d", [port("x")], port("o"), ["div", ["n", "1"], ["v", "x"]])
    assert_raises(EvalError) { div0.run({ "x" => 0 }) }
    big = ["v", "x"]
    3.times { big = ["pow", big, ["n", "64"]] }
    assert_raises(BudgetExceeded) { mkcap("t.b", [port("x")], port("o"), big).run({ "x" => 12_345 }) }
    assert_raises(BudgetExceeded) { Evaluator.new(fuel: 3).eval(["add", ["n", "1"], ["n", "2"], ["n", "3"], ["n", "4"]], {}) }
    assert_raises(NotApplicable) { mkcap("t.n", [port("x")], port("o"), ["n", "1"], conditions: [["gt", ["v", "x"], ["n", "0"]]]).run({ "x" => -1 }) }
  end

  def test_units_are_exact
    assert_equal Rational(381, 1250), Units.factor("ft", "m")
    assert_equal Rational(1, 100), Units.factor("cm", "m")
    assert_nil Units.factor("m", "kg")
    assert_equal Rational(1), Units.factor("widget", "widget")
  end

  def test_content_addressing
    a = area_cap
    b = area_cap("other.lineage")
    assert_equal a.id, b.id, "lineage/version/evidence are not part of the content id"
    refute_equal a.id, a.with("inputs" => a.inputs.map { |i| i.merge("unit" => "ft") }).id
  end

  def test_store_supersede_rollback_history_snapshot
    s = Store.new
    v1 = area_cap
    mkcap("geo.area", [port("l", "length", "m"), port("w", "width", "m")], port("a", "area", "m2"), ["mul", ["v", "w"], ["v", "l"], ["n", "1"]]).with("version" => 2)
    v3 = mkcap("geo.area", [port("l", "length", "m"), port("w", "width", "m")], port("a", "area", "m2"), ["mul", ["n", "2"], ["v", "w"], ["v", "l"]]).with("version" => 3)
    s.put(v1); s.activate(v1.id)
    s.supersede(v3)
    assert_equal v3.id, s.active_id_for("geo.area")
    snap = JSON.parse(JSON.generate(s.snapshot))
    s.rollback("geo.area")
    assert_equal v1.id, s.active_id_for("geo.area")
    assert_equal 2, s.history("geo.area").size, "history is preserved"
    assert s.fetch(v3.id), "superseded versions stay addressable"
    s.restore(snap)
    assert_equal v3.id, s.active_id_for("geo.area")
    assert_equal 1, s.size
    s.rollback("geo.area")
    s.rollback("geo.area")
    assert_equal 0, s.size
    assert_nil s.active_id_for("geo.area")
  end

  def test_state_root_changes_with_content
    a = store_with(area_cap)
    b = Store.new
    refute_equal a.state_root, b.state_root
    b.put(area_cap); b.activate(area_cap.id)
    assert_equal a.state_root, b.state_root
  end

  def test_save_load_round_trip
    s = store_with(area_cap)
    path = File.join(Dir.tmpdir, "li-store-#{Process.pid}.json")
    s.save(path)
    t = Store.load(path)
    assert_equal s.state_root, t.state_root
    assert_equal area_cap.id, t.active.first.id
  ensure
    File.delete(path) if path && File.exist?(path)
  end

  def test_probe_salt_changes_points_not_verdicts
    pts = Probe.points([[Rational(1), Rational(9)]], 3)
    Probe.salt = "deployment-secret"
    refute_equal pts, Probe.points([[Rational(1), Rational(9)]], 3)
    assert Validator.new(store: Store.new).validate(area_cap).ok?
    other = vec(mkcap("w.a", [port("l", "length", "m"), port("w", "width", "m")], port("a", "area", "m2"), ["mul", ["n", "2"], ["v", "l"], ["v", "w"]]),
                [{ "l" => "1", "w" => "1" }, { "l" => "2", "w" => "1" }, { "l" => "3", "w" => "1" }])
    assert_equal [:incompatible], Validator.new(store: store_with(area_cap)).validate(other).classes
  ensure
    Probe.salt = ""
  end
end
