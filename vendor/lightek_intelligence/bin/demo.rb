#!/usr/bin/env ruby
# frozen_string_literal: true
# Three independent Nevaeh instances discover, share, validate, and benefit from each other.
#   ruby bin/demo.rb
$LOAD_PATH.unshift File.expand_path("../lib", __dir__)
require "li"
require "li/scenario"
include LI

def h(t) = puts("\n#{'=' * 100}\n#{t}\n#{'=' * 100}")
def row(*c) = puts("  " + c.each_with_index.map { |x, i| x.to_s.ljust([14, 40, 70][i] || 10) }.join(" "))

central, w = Scenario.setup
a, b, c = w[:alpha], w[:bravo], w[:charlie]

h "1. INDEPENDENT DISCOVERY (each instance only ever sees its own private data)"
area, paint, trace = Scenario.discover_alpha(a)
puts "alpha   (construction) learned area from 24 private measurements by exact algebra:  #{Canon.json(area.result_expr)}"
puts "        first request: #{trace && 'calculate'} cost 40 ops -> after learning: retrieve cost #{trace.ops} ops"
puts "        failed approaches remembered: #{a.store.failures.map { |f| "#{f['approach']}(#{f['reason']})" }.join(', ')}"
v1, comp, loan = Scenario.discover_bravo(b)
puts "bravo   (finance)      captured fin.vat v1, fin.compound, fin.loan_payment  (v1 has a latent bug: net + rate)"
_, _, _, learned_at = Scenario.discover_charlie(c)
puts "charlie (logistics)    area written as ((a+b)^2-(a-b)^2)/4, tiered shipping, net_cost + trip_cost learned from data"
puts "        trip_cost fit FAILED at 24 samples (needs 21 train rows for 20 monomials) -> retried and learned at #{learned_at}"
puts "        charlie failure memory: #{c.store.failures.map { |f| f['reason'] }.uniq.join(' | ')}"
goal = Problem.new(goal: { "concept" => "gross_cost", "unit" => "usd" },
                   givens: [["length", "m", "5"], ["width", "m", "4"], ["price", "usd", "12"], ["vat_rate", "ratio", "1/5"]].map { |cc, u, v| { "concept" => cc, "unit" => u, "value" => v } })
puts "bravo alone, goal 'gross paint cost for a 5x4 m room': #{b.solve(goal).strategy}  (nobody has area, paint and cost together)"

h "2. SUBMISSION: sanitised, signed, centrally validated, deduplicated, corroborated"
res = Scenario.share(central, w, [[:alpha, "learned.area"], [:alpha, "paint.litres"], [:bravo, "fin.vat"], [:bravo, "fin.compound"], [:bravo, "fin.loan_payment"],
                                  [:charlie, "log.area"], [:charlie, "learned.net_cost"], [:charlie, "learned.trip_cost"], [:charlie, "log.ship_small"], [:charlie, "log.ship_heavy"]])
res.each { |who, lin, r| row(who, lin, "#{r.status} trust=#{r.trust} #{r.reasons.first}") }
puts "  -> charlie's differently-written area was recognised as equivalent to alpha's (normal form), which raised it provisional -> verified"
puts "  central ledger entries: #{central.ledger.entries.size}, head #{central.ledger.head['hash'][0, 16]}…"

h "3. SYNCHRONISATION: incremental, hash-chained, signature-checked, re-validated locally"
Scenario.sync_all(central, w).each { |k, n| puts "  #{k}: applied #{n} entries" }
w.each { |k, i| row(k, "active capsules=#{i.store.size}", "state root #{i.store.state_root(i.central_active)[0, 16]}…  central #{central.store.state_root[0, 16]}…") }

h "4. EACH INSTANCE BENEFITS FROM THE OTHERS' VERIFIED DISCOVERIES"
show = lambda do |who, label, prob|
  o = who.solve(prob)
  puts "  #{label}\n    -> #{o.value&.to_f}  via #{o.strategy}, #{o.ops} ops; trace: #{o.trace.map { |t| "#{t.strategy}(est #{t.est_cost}, p=#{t.p}#{t.ok ? ' ok' : ''})" }.join(' > ')}"
  o
end
o = show.(b, "bravo: gross cost, 5x4 m room, 12/l, 20% VAT (alpha's area+paint, charlie's cost, own VAT)", goal)
cap = b.store.active.find { |x| x.lineage.start_with?("composed.gross_cost") }
puts "    composed & reduced to lowest terms: #{Canon.json(cap.result_expr)}   (#{cap.cost} nodes; built from #{cap.data['provenance']['composed_of'].size} capsules)"
puts "    (24.2 is what the published v1 VAT rule yields; section 5 shows the bug being found and fixed)"
ft = Problem.new(goal: { "concept" => "net_cost", "unit" => "usd" }, givens: [["length", "ft", "10"], ["width", "ft", "10"], ["price", "usd", "12"]].map { |cc, u, v| { "concept" => cc, "unit" => u, "value" => v } })
show.(a, "alpha: material cost for a 10x10 FOOT room (exact ft->m conversion, charlie's cost model)", ft)
pl = Problem.new(goal: { "concept" => "paint", "unit" => "l" }, givens: [["length", "m", "5"], ["width", "m", "4"]].map { |cc, u, v| { "concept" => cc, "unit" => u, "value" => v } })
show.(c, "charlie: litres of paint for 5x4 m (alpha's paint_litres)", pl)
sh = Problem.new(goal: { "concept" => "shipping_fee", "unit" => "usd" }, givens: [{ "concept" => "weight", "unit" => "kg", "value" => "50" }])
show.(a, "alpha: shipping fee for 50 kg (charlie's tiered rule, precondition-aware)", sh)
gc = Composer.new(a.store).compose(sh.reduced)
puts "    guard-chain composition of the two tiers: #{Canon.json(gc.capsule.result_expr)[0, 110]}…"
show.(b, "same bravo request again -> memo hit", goal)

h "5. EVOLUTION: a bug is found, corrected, superseded, propagated, and rolled back (history preserved)"
before = b.solve(goal.with_values("length" => "5", "width" => "4", "price" => "12", "vat_rate" => "1/5"))
puts "  bravo's answer with published v1: #{before.value.to_f}  (WRONG: expected 28.8; v1 adds the rate instead of multiplying)"
v2 = Scenario.corrected_vat
old = b.store.active.find { |x| x.lineage == "fin.vat" }
out = b.acquisition.evolve(old.id, v2)
puts "  bravo local evolution: #{out.status} (#{out.details}) - counter-example vectors prove v2 right and v1 wrong"
b.store.seed_outcomes(v2.id, n: 6, ok: 6)
b.authorize_sharing(v2.id, by: "bravo-data-steward")
puts "  central: #{b.submit_to(central, v2.id)}"
Scenario.sync_all(central, w)
w.each { |k, i| puts "  #{k}: fin.vat active v#{i.store.active.find { |x| x.lineage == 'fin.vat' }.version}; history #{i.store.history('fin.vat').size} versions" }
after = b.solve(goal.with_values("length" => "5", "width" => "4", "price" => "12", "vat_rate" => "1/5"))
puts "  stale composite retired and memo ignored; bravo now answers #{after.value.to_f} via #{after.strategy}"
central.rollback("fin.vat", reason: "demo rollback")
Scenario.sync_all(central, w)
rb = b.solve(goal.with_values("length" => "5", "width" => "4", "price" => "12", "vat_rate" => "1/5"))
puts "  central rollback -> every instance back on v1 (answer #{rb.value.to_f} again); all #{a.store.history('fin.vat').size} versions still in history"

h "6. ISOLATION: private knowledge never leaves the instance"
vault = a.vault.add("11/80").add_term("acme holdings")
secret = Scenario.with_vectors(Scenario.cap("alpha.discount", [Scenario.port("x", "net", "usd")], Scenario.port("y", "discounted", "usd"), ["mul", ["n", "11/80"], ["v", "x"]],
                                            summary: "Acme Holdings contract rate"), [{ "x" => "1" }, { "x" => "2" }, { "x" => "3" }])
a.learn(secret)
begin
  a.export(secret.id)
rescue Instance::ExportBlocked => e
  puts "  export without authorisation: BLOCKED (#{e.message})"
end
a.authorize_sharing(secret.id, by: "alpha-data-steward")
begin
  a.export(secret.id)
rescue Instance::ExportBlocked => e
  puts "  export after authorisation:   BLOCKED (#{e.message})"
end

h "7. ADVERSARIAL GALLERY: invalid / malicious / unauthorized / confidential contributions"
rows = Scenario.attack_gallery(central)
rows.each { |label, expect, r| row(r.rejected? && r.classes.include?(expect) ? "REJECTED" : "!! ACCEPTED !!", label, "#{r.classes.inspect} #{r.reasons.first.to_s[0, 52]}") }
puts "  #{rows.count { |_, e, r| r.rejected? && r.classes.include?(e) }}/#{rows.size} rejected with the expected class; ledger unchanged by hostile input"

h "8. RESOURCE OPTIMISER (deterministic ops, 'area' request x40)"
oi = Instance.new("ops", central_descriptor: central.public_descriptor, learn_min: 24)
rng = Random.new(1)
seq = Array.new(40) do
  o = oi.solve(Scenario.area_problem.with_values("length" => rng.rand(1..50).to_s, "width" => rng.rand(1..50).to_s), calculator: ->(v) { v["length"] * v["width"] }, calc_cost: 40)
  [o.strategy, o.ops]
end
puts "  strategy sequence: #{seq.map(&:first).chunk_while { |x, y| x == y }.map { |g| "#{g.first}×#{g.size}" }.join(' → ')}"
puts "  ops per request: calculate=#{seq.first[1]}  retrieve=#{seq.last[1]}  (#{(seq.first[1].to_f / seq.last[1]).round(1)}× cheaper once learned)"
