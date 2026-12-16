# frozen_string_literal: true
require_relative "test_helper"

class TestValidator < Minitest::Test
  include Helpers

  def v(s = nil) = Validator.new(store: s || Store.new)

  def test_valid_capsule_passes_all_checks
    rep = v.validate(area_cap)
    assert rep.ok?, rep.reasons.inspect
    assert_equal %w[schema safety identity applicability correctness reproducibility compatibility efficiency], rep.checks.map { |c| c[:name] }
  end

  def test_each_failure_class
    base = area_cap
    assert_equal [:incorrect], v.validate(base.with("evidence" => { "vectors" => [{ "in" => { "l" => "1", "w" => "1" }, "out" => "9" }] * 3 })).classes
    assert_equal [:incorrect], v.validate(base.with("evidence" => {})).classes
    assert_includes v.validate(base.with("bogus" => 1)).classes, :invalid
    unsat = vec(mkcap("u.n", [port("x")], port("y"), ["v", "x"], conditions: [["gt", ["v", "x"], ["n", "5"]], ["lt", ["v", "x"], ["n", "3"]]]), [])
    assert_equal [:inapplicable], v.validate(unsat.with("evidence" => { "vectors" => [] })).classes
  end

  def test_inefficiency_limit
    heavy = ["add", *Array.new(6) { ["add", *Array.new(10) { ["mul", ["v", "x"], ["v", "x"]] }] }]
    c = vec(mkcap("h.v", [port("x")], port("y"), heavy), [{ "x" => "1" }, { "x" => "2" }, { "x" => "3" }])
    rep = Validator.new(store: Store.new, limits: { max_cost: 100 }).validate(c)
    assert_equal [:inefficient], rep.classes
  end

  def test_conflict_with_active_knowledge_is_incompatible
    s = store_with(area_cap)
    wrong = vec(mkcap("w.a", [port("l", "length", "m"), port("w", "width", "m")], port("a", "area", "m2"), ["mul", ["n", "2"], ["v", "l"], ["v", "w"]]),
                [{ "l" => "1", "w" => "1" }, { "l" => "2", "w" => "1" }, { "l" => "3", "w" => "1" }])
    assert_equal [:incompatible], Validator.new(store: s).validate(wrong).classes
  end

  def test_disjoint_domains_are_compatible
    a = vec(mkcap("s.a", [port("w", "weight", "kg")], port("f", "fee", "usd"), ["n", "5"], conditions: [["le", ["v", "w"], ["n", "20"]]]), [{ "w" => "1" }, { "w" => "2" }, { "w" => "3" }])
    b = vec(mkcap("s.b", [port("w", "weight", "kg")], port("f", "fee", "usd"), ["n", "9"], conditions: [["gt", ["v", "w"], ["n", "20"]]]), [{ "w" => "21" }, { "w" => "22" }, { "w" => "23" }])
    assert Validator.new(store: store_with(a)).validate(b).ok?
  end

  def test_tamper_detection_and_call_dependencies
    c = area_cap
    assert_equal [:malicious], v.validate(c, expected_id: "0" * 64).classes
    s = store_with(c)
    caller = vec(mkcap("c.a", [port("l", "length", "m"), port("w", "width", "m")], port("a", "area", "m2"),
                       ["call", c.id, { "l" => ["v", "l"], "w" => ["v", "w"] }]), [{ "l" => "3", "w" => "4" }, { "l" => "5", "w" => "2" }, { "l" => "1", "w" => "1" }], resolver: s.resolver)
    assert Validator.new(store: s).validate(caller).ok?
    assert_equal Rational(12), caller.run({ "l" => 3, "w" => 4 }, resolver: s.resolver).value
    assert_equal c.skey(s.resolver), caller.skey(s.resolver), "calls are inlined when reducing"
  end
end

class TestPrivacy < Minitest::Test
  include Helpers
  P = LI::Privacy

  def kinds(data, **kw) = P::Scanner.new(**kw).scan(data).map(&:kind).uniq

  def test_detectors
    assert_includes kinds("mail me at a.b@corp.io"), :email
    assert_includes kinds("ssn 078-05-1120"), :ssn
    assert_includes kinds("card 4111 1111 1111 1111"), :credit_card
    refute_includes kinds("1234567890123456"), :credit_card, "Luhn-invalid digit runs are not cards"
    assert_includes kinds("call 407-555-0143"), :phone
    assert_includes kinds("db://admin:pw@10.0.0.1/x"), :url_credentials
    assert_includes kinds("tok eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc"), :jwt
    assert_empty kinds({ "id" => "a" * 64, "summary" => "area of a rectangle", "x" => "3/4" })
  end

  def test_vault_and_terms
    v = P::Vault.new(salt: "s").add("ACME-4471").add("11/80").add_term("Acme Holdings")
    assert_includes kinds({ "k" => "acme-4471" }, vault: v), :vault_value
    assert_includes kinds({ "procedure" => { "result" => ["n", "11/80"] } }, vault: v), :vault_value
    assert_includes kinds({ "summary" => "for ACME HOLDINGS only" }, vault: v), :private_term
    assert_empty kinds({ "summary" => "generic" }, vault: v)
  end

  def test_instance_export_gate
    central = Central.new
    i = Instance.new("t1", central_descriptor: central.public_descriptor, vault: P::Vault.new(salt: "t1").add("11/80").add_term("acme"))
    central.enroll("t1", i.public_descriptor)
    disc = vec(mkcap("p.d", [port("x", "net", "usd")], port("y", "discounted", "usd"), ["mul", ["n", "11/80"], ["v", "x"]], summary: "discount"),
               [{ "x" => "1" }, { "x" => "2" }, { "x" => "3" }])
    i.learn(disc)
    assert_raises(Instance::ExportBlocked) { i.export(disc.id) }           # not authorised
    i.authorize_sharing(disc.id, by: "steward")
    err = assert_raises(Instance::ExportBlocked) { i.export(disc.id) }     # vault literal
    assert_includes err.findings.map(&:kind), :vault_value
    named = vec(mkcap("p.n", [port("x", "net", "usd")], port("y", "d2", "usd"), ["mul", ["n", "1/3"], ["v", "x"]], summary: "ACME special rate"),
                [{ "x" => "1" }, { "x" => "2" }, { "x" => "3" }])
    i.learn(named)
    i.authorize_sharing(named.id, by: "steward")
    err = assert_raises(Instance::ExportBlocked) { i.export(named.id) }
    assert_includes err.findings.map(&:kind), :private_term
  end

  def test_export_strips_private_evidence_and_is_synthetic
    central = Central.new
    i = Instance.new("t2", central_descriptor: central.public_descriptor)
    central.enroll("t2", i.public_descriptor)
    c = vec(mkcap("p.s", [port("x")], port("y"), ["mul", ["n", "3"], ["v", "x"]]), [{ "x" => "1234567/3" }, { "x" => "99" }, { "x" => "77" }])
    i.learn(c)
    i.authorize_sharing(c.id, by: "steward")
    env = i.export(c.id)
    vs = env["capsule"]["evidence"]["vectors"]
    assert vs.all? { |x| x["public"] }
    refute_includes Canon.json(env), "1234567/3", "customer-observed values never leave the instance"
    assert_nil env["capsule"]["provenance"]
  end
end
