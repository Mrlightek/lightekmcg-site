# frozen_string_literal: true
require_relative "test_helper"

class TestSyncCentral < Minitest::Test
  include Helpers

  def published_world
    central, w = world
    Scenario.discover_alpha(w[:alpha]); Scenario.discover_bravo(w[:bravo]); Scenario.discover_charlie(w[:charlie])
    res = Scenario.share(central, w, [[:alpha, "learned.area"], [:bravo, "fin.vat"], [:charlie, "learned.net_cost"], [:charlie, "log.ship_small"]])
    [central, w, res]
  end

  def test_incremental_sync_checksums_and_idempotence
    central, w, = published_world
    assert_equal 4, w[:bravo].sync!(central)
    assert_equal 0, w[:bravo].sync!(central)
    Scenario.share(central, w, [[:bravo, "fin.compound"]])
    assert_equal 1, w[:bravo].sync!(central), "only the delta is transferred"
    assert_equal central.store.state_root, w[:bravo].store.state_root(w[:bravo].central_active)
    assert_equal central.ledger.head["seq"], w[:bravo].seq
  end

  def test_tampered_entry_is_rejected_and_state_unchanged
    central, w, = published_world
    bundle = central.pull(since: 0)
    bundle["entries"][1]["capsule"]["tags"] = ["evil"]
    evil = Object.new
    evil.define_singleton_method(:pull) { |since:| bundle }
    err = assert_raises(Instance::SyncError) { w[:alpha].sync!(evil) }
    assert_match(/hash mismatch|chain/, err.message)
    assert_equal 1, w[:alpha].seq, "entries before the tampered one stay applied; nothing after"
  end

  def test_forged_central_signature_gap_and_replay
    central, w, = published_world
    forger = Ledger.new(Crypto::Signer.generate)
    fake = nil
    central.ledger.entries.each { |e| fake = forger.append(e.reject { |k, _| %w[seq prev hash sig].include?(k) }) }
    evil = Object.new
    evil.define_singleton_method(:pull) { |since:| { "entries" => forger.since(since), "head" => forger.head, "root" => "x" } }
    assert_raises(Instance::SyncError) { w[:alpha].sync!(evil) }
    gap = Object.new
    gap.define_singleton_method(:pull) { |since:| { "entries" => central.ledger.since(since).drop(1), "head" => {}, "root" => "x" } }
    assert_match(/gap/, assert_raises(Instance::SyncError) { w[:bravo].sync!(gap) }.message)
    w[:charlie].sync!(central)
    replay = Object.new
    replay.define_singleton_method(:pull) { |since:| { "entries" => central.ledger.since(0), "head" => {}, "root" => "x" } }
    assert_raises(Instance::SyncError) { w[:charlie].sync!(replay) }
    refute_nil fake
  end

  def test_supersede_and_rollback_propagate
    central, w, = published_world
    Scenario.sync_all(central, w)
    v1 = central.store.active.find { |c| c.lineage == "fin.vat" }
    v2 = Scenario.corrected_vat
    assert_equal :superseded, w[:bravo].acquisition.evolve(w[:bravo].store.active.find { |c| c.lineage == "fin.vat" }.id, v2).status
    w[:bravo].store.seed_outcomes(v2.id, n: 6, ok: 6)
    w[:bravo].authorize_sharing(v2.id, by: "steward")
    assert w[:bravo].submit_to(central, v2.id).published?
    Scenario.sync_all(central, w)
    w.each_value { |i| assert_equal v2.id, i.store.active_id_for(i.store.active.find { |c| c.output["concept"] == "gross_cost" }.lineage) }
    central.rollback("fin.vat", reason: "regression found in the field")
    Scenario.sync_all(central, w)
    w.each_value { |i| assert_equal v1.id, i.store.active.find { |c| c.output["concept"] == "gross_cost" }.id }
    assert_equal 2, w[:alpha].store.history(w[:alpha].store.active.find { |c| c.output["concept"] == "gross_cost" }.lineage).size, "history survives rollback"
  end

  def test_reconcile_heals_divergence_and_rejects_forged_repair
    central, w, = published_world
    a = w[:alpha]
    a.sync!(central)
    victim = a.store.active.find { |c| c.output["concept"] == "net_cost" }
    a.store.deactivate_lineage(victim.lineage)
    refute_equal central.store.state_root, a.store.state_root(a.central_active)
    a.sync!(central)
    assert_equal central.store.state_root, a.store.state_root(a.central_active)
    assert a.store.active?(victim.id)
    b = w[:bravo]
    b.sync!(central)
    b.store.deactivate_lineage(b.store.active.find { |c| c.output["concept"] == "net_cost" }.lineage)
    liar = Object.new
    %i[pull buckets reconcile].each { |m| liar.define_singleton_method(m) { |*args, **kw| central.public_send(m, *args, **kw) } }
    liar.define_singleton_method(:fetch) do |ids|
      central.fetch(ids).map { |x| x.merge("capsule" => x["capsule"].merge("tags" => ["evil"])) }
    end
    assert_raises(Instance::SyncError) { b.sync!(liar) }
  end

  def test_local_equivalent_is_aliased_not_duplicated
    central, w, = published_world
    Scenario.sync_all(central, w)
    c = w[:charlie]
    local = c.store.active.find { |x| x.lineage == "log.area" }
    assert_nil local, "charlie's own area was a duplicate; nothing active under its local lineage"
    assert_equal 1, c.store.active.count { |x| x.output["concept"] == "area" }
    assert c.store.fetch(Capsule.from(Scenario.discover_charlie(Instance.new("x", central_descriptor: central.public_descriptor))[0].data).id)
  end

  def test_trust_levels_and_min_trust_policy
    central, w = world
    Scenario.discover_alpha(w[:alpha])
    Scenario.share(central, w, [[:alpha, "learned.area"]])
    strict = Instance.new("strict", central_descriptor: central.public_descriptor, min_trust: "verified")
    central.enroll("strict", strict.public_descriptor)
    strict.sync!(central)
    prob = Problem.new(goal: { "concept" => "area", "unit" => "m2" }, givens: [{ "concept" => "length", "unit" => "m", "value" => "2" }, { "concept" => "width", "unit" => "m", "value" => "3" }])
    assert_nil strict.retriever.solve(prob), "provisional knowledge is not used under a verified-only policy"
    Scenario.discover_charlie(w[:charlie])
    r = Scenario.share(central, w, [[:charlie, "log.area"]])
    assert_equal :duplicate, r[0][2].status
    assert_equal "verified", r[0][2].trust, "independent corroboration promotes to verified"
    strict.sync!(central)
    assert_equal 6, strict.retriever.solve(prob).value
  end

  def test_pending_until_quorum_for_unattested
    central, w = world
    mk = ->(who) do
      i = w[who]
      c = vec(mkcap("q.x", [port("x")], port("y"), ["mul", ["n", "7"], ["v", "x"]]), [{ "x" => "1" }, { "x" => "2" }, { "x" => "3" }])
      i.learn(c)
      i.authorize_sharing(c.id, by: "s")
      i.submit_to(central, c.id)
    end
    r1 = mk.(:alpha)
    assert_equal :pending, r1.status
    assert_equal 0, central.ledger.entries.size, "pending knowledge is not distributed"
    r2 = mk.(:bravo)
    assert_equal :published, r2.status
    assert_equal "verified", r2.trust
  end

  def test_supersede_policy_owner_vs_non_owner
    central, w, = published_world
    Scenario.sync_all(central, w)
    v2 = Scenario.corrected_vat
    old = w[:alpha].store.active.find { |c| c.output["concept"] == "gross_cost" }
    w[:alpha].acquisition.evolve(old.id, v2)
    w[:alpha].store.seed_outcomes(v2.id, n: 6, ok: 6)
    w[:alpha].authorize_sharing(v2.id, by: "s")
    r = w[:alpha].submit_to(central, v2.id)
    assert_equal :pending, r.status, "non-owner supersession needs corroboration"
    assert_equal old.id, central.store.active.find { |c| c.output["concept"] == "gross_cost" }.id
    w[:charlie].sync!(central)
    cold = w[:charlie].store.active.find { |c| c.output["concept"] == "gross_cost" }
    w[:charlie].acquisition.evolve(cold.id, v2)
    w[:charlie].store.seed_outcomes(v2.id, n: 6, ok: 6)
    w[:charlie].authorize_sharing(v2.id, by: "s")
    r2 = w[:charlie].submit_to(central, v2.id)
    assert r2.published?
    assert_equal v2.id, central.store.active.find { |c| c.output["concept"] == "gross_cost" }.id
    noimp = Scenario.corrected_vat
    assert_equal :equivalent, Evolution.assess(noimp, noimp, central.store.resolver).verdict
  end

  def test_lineage_collision_forks_and_quarantine_and_quota
    central, w = world(quota: 4)
    a = w[:alpha]
    c1 = vec(mkcap("same.name", [port("x")], port("y"), ["mul", ["n", "2"], ["v", "x"]]), [{ "x" => "1" }, { "x" => "2" }, { "x" => "3" }])
    c2 = vec(mkcap("same.name", [port("x", "other")], port("y", "thing"), ["mul", ["n", "3"], ["v", "other"]]), [{ "x" => "1" }, { "x" => "2" }, { "x" => "3" }]) rescue nil
    c2 = vec(mkcap("same.name", [port("x", "q")], port("y", "thing"), ["mul", ["n", "3"], ["v", "x"]]), [{ "x" => "1" }, { "x" => "2" }, { "x" => "3" }])
    [c1, c2].each { |c| a.learn(c); a.store.seed_outcomes(c.id, n: 9, ok: 9); a.authorize_sharing(c.id, by: "s") }
    assert a.submit_to(central, c1.id).published?
    assert a.submit_to(central, c2.id).published?
    assert_equal 2, central.store.active.map(&:lineage).uniq.size
    assert central.store.active.any? { |c| c.lineage.include?("~") }
    # quota
    b = w[:bravo]
    rows = Array.new(6) { |n| b.sign_envelope(Scenario.shareable_data(lineage: "bulk.n#{n}", result: ["mul", ["n", (n + 2).to_s], ["v", "x"]]), "0" * 64) }
    res = rows.map { |e| central.submit(e) }
    assert res.any? { |r| r.classes.include?(:rate_limited) }
    # quarantine after repeated malicious submissions
    z = Instance.new("zed", central_descriptor: central.public_descriptor)
    central.enroll("zed", z.public_descriptor, quota: 100)
    6.times do |n|
      d = Scenario.shareable_data(result: ["system", "x#{n}"])
      r = central.submit(z.sign_envelope(d, "0" * 64))
      assert r.rejected?
    end
    last = central.submit(z.sign_envelope(Scenario.shareable_data, "0" * 64))
    assert_match(/quarantined/, last.reasons.first)
  end

  def test_hmac_fallback_scheme_end_to_end
    central = Central.new(signer: Crypto::Signer.generate(scheme: "hmac-sha256"))
    i = Instance.new("h", central_descriptor: central.public_descriptor, signer: Crypto::Signer.generate(scheme: "hmac-sha256"))
    central.enroll("h", i.public_descriptor)
    c = vec(mkcap("h.c", [port("x")], port("y"), ["mul", ["n", "2"], ["v", "x"]]), [{ "x" => "1" }, { "x" => "2" }, { "x" => "3" }])
    i.learn(c); i.store.seed_outcomes(c.id, n: 9, ok: 9); i.authorize_sharing(c.id, by: "s")
    assert i.submit_to(central, c.id).published?
    j = Instance.new("j", central_descriptor: central.public_descriptor)
    assert_equal 1, j.sync!(central)
    assert_equal "hmac-sha256", central.public_descriptor["scheme"]
  end
end
