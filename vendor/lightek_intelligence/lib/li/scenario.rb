# frozen_string_literal: true
module LI
  # The three-instance demonstration (shared by bin/demo.rb and test/test_scenario.rb).
  #   alpha   (construction): discovers rect_area (by fitting observations), paint_litres (captured procedure)
  #   bravo   (finance)     : vat_gross (v1 wrong -> corrected v2), compound_balance, loan_payment
  #   charlie (logistics)   : rect_area (written differently), material_cost + trip_cost (fitted), tiered shipping
  module Scenario
    module_function

    def port(name, concept = name, unit = "", **extra) = { name: name, concept: concept, unit: unit }.merge(extra)

    def cap(lineage, ins, out, result, **kw)
      Capsule.build(lineage: lineage, domain: kw.delete(:domain) || "demo", inputs: ins, output: out, result: result, **kw)
    end

    def r(x) = Rational(x)

    # attach reproducible vectors computed from the procedure on the given points
    def with_vectors(c, points, resolver: nil)
      vs = points.map do |pt|
        env = pt.transform_values { |v| Rational(v) }
        { "in" => env.transform_values { |v| Canon.rat(v) }, "out" => Capsule.fmt(c.run(env, resolver: resolver).value) }
      end
      c.with("evidence" => c.evidence.merge("vectors" => vs))
    end

    def setup(central_opts = {})
      central = Central.new(**{ quorum: 2, k_min: 5 }.merge(central_opts))
      desc = central.public_descriptor
      inst = %w[alpha bravo charlie].to_h do |n|
        [n.to_sym, Instance.new("tenant-#{n}", central_descriptor: desc, domain: n == "alpha" ? "construction" : n == "bravo" ? "finance" : "logistics")]
      end
      inst.each_value { |i| central.enroll(i.tenant, i.public_descriptor) }
      [central, inst]
    end

    def area_problem(unit_in = "m", unit_out = "m2") =
      Problem.new(goal: { "concept" => "area", "unit" => unit_out },
                  givens: [{ "concept" => "length", "unit" => unit_in }, { "concept" => "width", "unit" => unit_in }])

    # ---------------------------------------------------------------------------------------------
    def discover_alpha(a)
      rng = Random.new(11)
      legacy = ->(v) { v["length"] * v["width"] }       # legacy app code: "calculate"
      trace = nil
      30.times do
        vals = { "length" => Rational(rng.rand(2..80), 2).to_s, "width" => Rational(rng.rand(2..60), 2).to_s }
        trace = a.solve(area_problem.with_values(vals), calculator: legacy, calc_cost: 40)
      end
      paint = cap("paint.litres", [port("area", "area", "m2")], port("litres", "paint", "l"),
                  ["div", ["v", "area"], ["v", "coverage"]], domain: "construction", tags: %w[paint coverage],
                  summary: "litres of paint for an area", parameters: { "coverage" => { "default" => "10", "unit" => "m2/l" } })
      paint = with_vectors(paint, [{ "area" => "20" }, { "area" => "35" }, { "area" => "7/2" }, { "area" => "100" }])
      a.learn(paint)
      a.store.seed_outcomes(paint.id, n: 14, ok: 14)
      # failed approach recorded: the area data is not linear
      area = a.store.active.find { |c| c.lineage == "learned.area" }
      [area, paint, trace]
    end

    def discover_bravo(b)
      v1 = cap("fin.vat", [port("net", "net_cost", "usd"), port("rate", "vat_rate", "ratio", min: "0", max: "1")],
               port("gross", "gross_cost", "usd"), ["add", ["v", "net"], ["v", "rate"]], domain: "finance",
               tags: %w[vat tax], summary: "gross price including VAT")
      v1 = with_vectors(v1, [{ "net" => "100", "rate" => "1/5" }, { "net" => "50", "rate" => "1/10" }, { "net" => "10", "rate" => "1/4" }])
      b.learn(v1)
      b.store.seed_outcomes(v1.id, n: 12, ok: 12)
      comp = cap("fin.compound", [port("principal", "principal", "usd"), port("rate", "annual_rate", "ratio", min: "0", max: "1"),
                                  port("years", "years", "", min: "0", max: "50")],
                 port("balance", "balance", "usd"), ["mul", ["v", "principal"], ["pow", ["add", ["n", "1"], ["v", "rate"]], ["v", "years"]]],
                 domain: "finance", tags: %w[interest compound], summary: "compound interest balance")
      comp = with_vectors(comp, [{ "principal" => "1000", "rate" => "1/10", "years" => "2" }, { "principal" => "200", "rate" => "1/20", "years" => "3" },
                                 { "principal" => "50", "rate" => "1/2", "years" => "1" }])
      b.learn(comp)
      b.store.seed_outcomes(comp.id, n: 9, ok: 9)
      loan = cap("fin.loan_payment", [port("principal", "principal", "usd"), port("rate", "period_rate", "ratio", min: "0", max: "1"),
                                      port("periods", "periods", "", min: "1", max: "360")],
                 port("payment", "payment", "usd"),
                 ["if", ["eq", ["v", "rate"], ["n", "0"]], ["div", ["v", "principal"], ["v", "periods"]],
                  ["div", ["mul", ["v", "principal"], ["v", "rate"]],
                   ["sub", ["n", "1"], ["pow", ["add", ["n", "1"], ["v", "rate"]], ["neg", ["v", "periods"]]]]]],
                 domain: "finance", tags: %w[loan amortisation], summary: "level payment of an amortised loan")
      loan = with_vectors(loan, [{ "principal" => "1200", "rate" => "0", "periods" => "12" }, { "principal" => "1000", "rate" => "1/10", "periods" => "2" },
                                 { "principal" => "500", "rate" => "1/5", "periods" => "1" }])
      b.learn(loan)
      b.store.seed_outcomes(loan.id, n: 7, ok: 7)
      [v1, comp, loan]
    end

    def corrected_vat
      v2 = cap("fin.vat", [port("net", "net_cost", "usd"), port("rate", "vat_rate", "ratio", min: "0", max: "1")],
               port("gross", "gross_cost", "usd"), ["mul", ["v", "net"], ["add", ["n", "1"], ["v", "rate"]]], domain: "finance",
               tags: %w[vat tax], summary: "gross price including VAT")
      v2 = with_vectors(v2, [{ "net" => "100", "rate" => "1/5" }, { "net" => "50", "rate" => "1/10" }, { "net" => "10", "rate" => "1/4" }])
      v2.with("evidence" => v2.evidence.merge("corrections" => [
        { "in" => { "net" => "100", "rate" => "1/5" }, "out" => "120" }, { "in" => { "net" => "40", "rate" => "1/2" }, "out" => "60" }
      ]))
    end

    def discover_charlie(c)
      rng = Random.new(23)
      area2 = cap("log.area", [port("side_a", "length", "m"), port("side_b", "width", "m")], port("a", "area", "m2"),
                  ["div", ["sub", ["pow", ["add", ["v", "side_a"], ["v", "side_b"]], ["n", "2"]],
                           ["pow", ["sub", ["v", "side_a"], ["v", "side_b"]], ["n", "2"]]], ["n", "4"]],
                  domain: "logistics", tags: %w[area rectangle], summary: "rectangle area via difference of squares")
      area2 = with_vectors(area2, [{ "side_a" => "3", "side_b" => "4" }, { "side_a" => "10", "side_b" => "2" }, { "side_a" => "7", "side_b" => "7/2" }])
      c.learn(area2)
      c.store.seed_outcomes(area2.id, n: 20, ok: 20)
      mat = Problem.new(goal: { "concept" => "net_cost", "unit" => "usd" },
                        givens: [{ "concept" => "paint", "unit" => "l" }, { "concept" => "price", "unit" => "usd" }])
      30.times do
        vals = { "paint" => rng.rand(1..60).to_s, "price" => Rational(rng.rand(10..90), 4).to_s }
        c.solve(mat.with_values(vals), calculator: ->(v) { v["paint"] * v["price"] }, calc_cost: 60)
      end
      trip = Problem.new(goal: { "concept" => "trip_cost", "unit" => "usd" },
                         givens: [{ "concept" => "distance", "unit" => "km" }, { "concept" => "consumption", "unit" => "l" },
                                  { "concept" => "fuel_price", "unit" => "usd" }])
      learned_at = nil
      52.times do |i|
        vals = { "distance" => rng.rand(20..900).to_s, "consumption" => Rational(rng.rand(40..120), 10).to_s,
                 "fuel_price" => Rational(rng.rand(100..220), 100).to_s }
        c.solve(trip.with_values(vals), calculator: ->(v) { v["distance"] * v["consumption"] * v["fuel_price"] / 100 }, calc_cost: 300)
        learned_at ||= i + 1 if c.store.active.any? { |x| x.lineage == "learned.trip_cost" }
      end
      small = cap("log.ship_small", [port("weight", "weight", "kg", min: "0", max: "500")], port("fee", "shipping_fee", "usd"),
                  ["n", "5"], conditions: [["le", ["v", "weight"], ["n", "20"]]], domain: "logistics", tags: %w[shipping tier],
                  summary: "flat fee up to 20 kg")
      small = with_vectors(small, [{ "weight" => "1" }, { "weight" => "10" }, { "weight" => "20" }])
      heavy = cap("log.ship_heavy", [port("weight", "weight", "kg", min: "0", max: "500")], port("fee", "shipping_fee", "usd"),
                  ["add", ["n", "5"], ["mul", ["n", "3/4"], ["sub", ["v", "weight"], ["n", "20"]]]],
                  conditions: [["gt", ["v", "weight"], ["n", "20"]]], domain: "logistics", tags: %w[shipping tier],
                  summary: "per-kg surcharge above 20 kg")
      heavy = with_vectors(heavy, [{ "weight" => "40" }, { "weight" => "100" }, { "weight" => "21" }])
      [small, heavy].each { |x| c.learn(x); c.store.seed_outcomes(x.id, n: 9, ok: 9) }
      [area2, small, heavy, learned_at]
    end

    # Share everything that is generic and authorised; returns [[who, lineage, result], ...]
    def share(central, inst, names)
      names.map do |who, lineage|
        i = inst.fetch(who)
        cap = i.store.active.find { |x| x.lineage == lineage } or raise "#{who} has no #{lineage}"
        i.authorize_sharing(cap.id, by: "#{who}-data-steward")
        [who, lineage, i.submit_to(central, cap.id)]
      end
    end

    def sync_all(central, inst) = inst.transform_values { |i| i.sync!(central) }

    # ---------------------------------------------------------------------------------------------
    # Adversarial gallery: every row is [label, expected failure class, Central::Result]
    def shareable_data(lineage: "atk.double", result: ["mul", ["n", "2"], ["v", "x"]], ins: nil, out: nil, tweak: nil)
      c = cap(lineage, ins || [port("x")], out || port("y"), result, summary: "doubles a number", tags: %w[demo])
      unless tweak == :no_vectors
        vs = %w[1 2 3].map do |x|
          out = begin
            Capsule.fmt(c.run({ "x" => Rational(x) }).value)
          rescue StandardError
            nil
          end
          { "in" => { "x" => x }, "out" => out || (2 * x.to_i).to_s }
        end
        c = c.with("evidence" => { "vectors" => vs })
      end
      d = Canon.dup(c.data)
      d["evidence"]["vectors"]&.each { |v| v["public"] = true }
      d["sharing"] = { "visibility" => "shareable", "authorized_by" => "steward", "scope" => "central", "classification" => "generic" }
      d["evidence"]["outcomes"] = { "n" => 10, "passes" => 10 }
      d
    end

    def attack_gallery(central)
      rows = []
      n = 0
      fresh = lambda do
        n += 1
        i = Instance.new("attacker-#{n}", central_descriptor: central.public_descriptor)
        central.enroll(i.tenant, i.public_descriptor)
        i
      end
      send_data = lambda do |label, expect, data, id: nil|
        i = fresh.call
        id ||= (Capsule.from(data).id rescue "0" * 64)
        env = (i.sign_envelope(data, id) rescue { "tenant" => i.tenant, "counter" => 1, "capsule" => data, "signature" => "00" })
        rows << [label, expect, central.submit(env)]
      end
      mut = ->(&blk) { d = shareable_data; blk.call(d); d }

      # --- invalid
      send_data.call("unknown top-level field", :invalid, mut.call { |d| d["backdoor"] = "x" })
      send_data.call("unbound variable", :invalid, shareable_data(result: ["add", ["v", "x"], ["v", "secret_global"]]))
      send_data.call("float in capsule JSON", :invalid, mut.call { |d| d["evidence"]["outcomes"]["mean_abs_err"] = 0.5 })
      send_data.call("code injected as variable name", :invalid, shareable_data(result: ["v", "x; system('id')"]))
      send_data.call("missing procedure result", :invalid, mut.call { |d| d["procedure"].delete("result") })
      # --- malicious
      send_data.call("unknown operation 'system'", :malicious, shareable_data(result: ["system", "rm -rf /"]))
      send_data.call("pow exponent 10^9", :malicious, shareable_data(result: ["pow", ["v", "x"], ["n", "1000000000"]]))
      bomb = ["v", "x"]
      3.times { bomb = ["pow", bomb, ["n", "64"]] }
      send_data.call("nested-pow resource bomb", :malicious, shareable_data(result: bomb))
      deep = ["v", "x"]
      30.times { deep = ["neg", deep] }
      send_data.call("expression depth bomb", :malicious, shareable_data(result: deep))
      send_data.call("oversized capsule (70 kB)", :malicious, mut.call { |d| d["summary"] = "a" * 70_000 })
      d = shareable_data
      send_data.call("tampered content id", :malicious, d, id: "f" * 64)
      # --- semantic failures
      send_data.call("evidence contradicts procedure", :incorrect, mut.call { |dd| dd["evidence"]["vectors"][0]["out"] = "999" })
      send_data.call("division by zero on admissible inputs", :inapplicable, shareable_data(result: ["div", ["n", "1"], ["sub", ["v", "x"], ["v", "x"]]]))
      send_data.call("no evidence", :incorrect, shareable_data(tweak: :no_vectors))
      send_data.call("call to unknown capsule", :incompatible, shareable_data(result: ["call", "a" * 64, { "x" => ["v", "x"] }]))
      # --- unauthorized
      ghost = Instance.new("ghost", central_descriptor: central.public_descriptor)
      rows << ["tenant never enrolled", :unauthorized, central.submit(ghost.sign_envelope(shareable_data, "0" * 64))]
      i = fresh.call
      forged = i.sign_envelope(shareable_data, "0" * 64)
      forged["signature"] = Crypto::Signer.generate.sign(Central.envelope_message(i.tenant, forged["counter"], forged["capsule"]))
      rows << ["forged signature", :unauthorized, central.submit(forged)]
      i = fresh.call
      env = i.sign_envelope(shareable_data, Capsule.from(shareable_data).id)
      central.submit(env)
      rows << ["replayed submission", :unauthorized, central.submit(env)]
      i = fresh.call
      central.revoke(i.tenant)
      rows << ["revoked tenant", :unauthorized, central.submit(i.sign_envelope(shareable_data, "0" * 64))]
      send_data.call("no sharing authorisation", :unauthorized, mut.call { |dd| dd.delete("sharing") })
      send_data.call("visibility private", :unauthorized, mut.call { |dd| dd["sharing"]["visibility"] = "private" })
      send_data.call("sharing scope not central", :unauthorized, mut.call { |dd| dd["sharing"]["scope"] = "partner" })
      # --- confidential
      send_data.call("e-mail address in summary", :confidential, mut.call { |dd| dd["summary"] = "ask jane.doe@acme-customer.com" })
      send_data.call("SSN in summary", :confidential, mut.call { |dd| dd["summary"] = "applicant 123-45-6789" })
      send_data.call("credit card in evidence", :confidential, mut.call { |dd| dd["evidence"]["vectors"][0]["out"] = "4111111111111111" })
      send_data.call("API key in summary", :confidential, mut.call { |dd| dd["summary"] = "key sk-abcdefghijklmnop1234" })
      send_data.call("AWS access key in summary", :confidential, mut.call { |dd| dd["summary"] = "AKIAIOSFODNN7EXAMPLE" })
      send_data.call("private key header in summary", :confidential, mut.call { |dd| dd["summary"] = "-----BEGIN RSA PRIVATE KEY-----" })
      send_data.call("credential assignment", :confidential, mut.call { |dd| dd["summary"] = "password=hunter2" })
      send_data.call("internal IP address", :confidential, mut.call { |dd| dd["summary"] = "host 10.20.30.40" })
      send_data.call("long numeric literal (account no.)", :confidential, shareable_data(result: ["add", ["v", "x"], ["n", "4417123456789113"]]))
      # --- poisoning: contradicts already-published knowledge (only meaningful once area is published)
      if central.store.active.any? { |c| c.output["concept"] == "area" }
        poison = shareable_data(lineage: "atk.area", ins: [port("length", "length", "m"), port("width", "width", "m")],
                                out: port("a", "area", "m2"), result: ["mul", ["n", "2"], ["v", "length"], ["v", "width"]])
        poison = Canon.dup(Capsule.from(poison).with("evidence" => { "vectors" => [{ "in" => { "length" => "1", "width" => "1" }, "out" => "2", "public" => true },
          { "in" => { "length" => "2", "width" => "1" }, "out" => "4", "public" => true }, { "in" => { "length" => "3", "width" => "1" }, "out" => "6", "public" => true }],
          "outcomes" => { "n" => 10, "passes" => 10 } }).data).merge("sharing" => shareable_data["sharing"])
        send_data.call("poisoning: contradicts published area", :incompatible, poison)
      end
      rows
    end
  end
end
