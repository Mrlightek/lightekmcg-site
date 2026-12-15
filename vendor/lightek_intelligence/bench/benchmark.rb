# frozen_string_literal: true
# Reproducible CPU / memory / time benchmarks.  Usage: ruby bench/benchmark.rb [--quick]
# Deterministic: fixed seeds; counts and "ops" are identical on every machine; times are medians of 3 runs.
$LOAD_PATH.unshift File.expand_path("../lib", __dir__)
require "li"
require "li/scenario"
require "json"
include LI

QUICK = ARGV.include?("--quick")
SIZES = QUICK ? [500, 2_000] : [1_000, 5_000, 20_000]

def rss_kb = File.read("/proc/self/status")[/VmRSS:\s+(\d+)/, 1].to_i
def cpu = Process.clock_gettime(Process::CLOCK_PROCESS_CPUTIME_ID)
def wall = Process.clock_gettime(Process::CLOCK_MONOTONIC)

def measure
  GC.start
  r0 = rss_kb; a0 = GC.stat(:total_allocated_objects); c0 = cpu; w0 = wall
  out = yield
  { cpu_s: (cpu - c0).round(4), wall_s: (wall - w0).round(4), rss_delta_mb: ((rss_kb - r0) / 1024.0).round(1),
    allocs: GC.stat(:total_allocated_objects) - a0, out: out }
end

def pct(a, q) = a.sort[[(a.size * q).ceil - 1, 0].max]
def median3 = Array.new(3) { yield }.sort[1]

CPU_MODEL = File.read("/proc/cpuinfo")[/model name\s*:\s*(.+)/, 1] rescue "unknown"
ENVINFO = { ruby: RUBY_VERSION, platform: RUBY_PLATFORM, cpu: CPU_MODEL, cores: File.read("/proc/cpuinfo").scan(/^processor/).size,
            ram_mb: (File.read("/proc/meminfo")[/MemTotal:\s+(\d+)/, 1].to_i / 1024), yjit: (defined?(RubyVM::YJIT) && RubyVM::YJIT.enabled?) || false }.freeze

CONCEPTS = Array.new(400) { |i| "c#{i}" }.freeze
TAGS = Array.new(40) { |i| "t#{i}" }.freeze

def gen_capsule(rng, i)
  arity = rng.rand(1..3)
  ins = CONCEPTS.sample(arity, random: rng)
  out = (CONCEPTS - ins).sample(random: rng)
  terms = Array.new(rng.rand(1..3)) do
    vars = ins.sample(rng.rand(1..[arity, 2].min), random: rng).map { |c| ["v", "x_#{c}"] }
    coef = Expr.n(rng.rand(1..9))
    ["mul", coef, *vars, *(vars.size == 1 ? [["v", "x_#{ins[0]}"]] : [])]
  end
  expr = terms.size == 1 ? terms[0] : ["add", *terms]
  expr = ["div", expr, Expr.n(rng.rand(2..9))] if rng.rand < 0.3
  Capsule.build(lineage: "g.k#{i}", domain: "dom#{i % 40}", inputs: ins.map { |c| { name: "x_#{c}", concept: c, unit: "" } },
                output: { name: "o", concept: out, unit: "" }, result: expr, tags: TAGS.sample(2, random: rng), summary: "synthetic #{out}")
end

def build_instance(n)
  rng = Random.new(2026)
  inst = Instance.new("bench", central_descriptor: Central.new.public_descriptor)
  caps = Array.new(n) { |i| gen_capsule(rng, i) }
  [inst, caps]
end

results = { env: ENVINFO, quick: QUICK }
puts "LI benchmark  ruby #{RUBY_VERSION}  #{CPU_MODEL}  (#{ENVINFO[:cores]} core, #{ENVINFO[:ram_mb]} MB)"

# ---- 1. ingest: canonicalise + index + dedup-register N capsules -------------------------------
ingest = {}
SIZES.each do |n|
  inst, caps = build_instance(n)
  m = measure { caps.each { |c| inst.store.put(c); inst.store.activate(c.id) } }
  ingest[n] = m.reject { |k, _| k == :out }.merge(per_capsule_us: (m[:cpu_s] / n * 1e6).round(1), rss_kb_per_capsule: (m[:rss_delta_mb] * 1024 / n).round(2))
  puts format("ingest   n=%-6d cpu=%.2fs  %.1f us/capsule  rss +%.1f MB", n, m[:cpu_s], ingest[n][:per_capsule_us], m[:rss_delta_mb])
end
results[:ingest] = ingest

# ---- 2. retrieval latency ------------------------------------------------------------------------
n = SIZES.last
inst, caps = build_instance(n)
caps.each { |c| inst.store.put(c); inst.store.activate(c.id) }
rng = Random.new(7)
sample = caps.sample(300, random: rng)
exact_q = sample.map do |c|
  Problem.new(goal: { "concept" => c.output["concept"], "unit" => "" },
              givens: c.inputs.map { |i| { "concept" => i["concept"], "unit" => "", "value" => "3" } })
end
lat = exact_q.map { |q| t = wall; inst.retriever.find(q); (wall - t) * 1e6 }
sim_q = sample.first(100).map { |c| Problem.new(goal: { "concept" => "nonexistent" }, givens: c.inputs.map { |i| { "concept" => i["concept"], "unit" => "" } }, tags: c.tags, text: c.data["summary"]) }
lat_sim = sim_q.map { |q| t = wall; inst.retriever.find(q); (wall - t) * 1e6 }
solve_lat = exact_q.first(100).map { |q| t = wall; inst.retriever.solve(q); (wall - t) * 1e6 }
hits = exact_q.count { |q| (m = inst.retriever.find(q).first) && %i[exact adapted].include?(m.kind) }
results[:retrieval] = { n: n, exact_find_us_p50: pct(lat, 0.5).round(1), exact_find_us_p95: pct(lat, 0.95).round(1),
                        similar_find_us_p50: pct(lat_sim, 0.5).round(1), similar_find_us_p95: pct(lat_sim, 0.95).round(1),
                        solve_us_p50: pct(solve_lat, 0.5).round(1), exact_hit_rate: hits.to_f / exact_q.size }
puts format("retrieve n=%d  exact p50=%.0fus p95=%.0fus | similar p50=%.0fus p95=%.0fus | solve p50=%.0fus | hit-rate %.0f%%",
            n, pct(lat, 0.5), pct(lat, 0.95), pct(lat_sim, 0.5), pct(lat_sim, 0.95), pct(solve_lat, 0.5), 100.0 * hits / exact_q.size)

inst = caps = sample = exact_q = sim_q = nil
GC.start

# ---- 3. composition (Knuth hyper-Dijkstra) ---------------------------------------------------------
comp = {}
SIZES.each do |sz|
  inst2, caps2 = build_instance(sz)
  caps2.each { |c| inst2.store.put(c); inst2.store.activate(c.id) }
  # a guaranteed chain of 12 steps hidden in the noise
  chain = Array.new(12) do |k|
    Capsule.build(lineage: "chain.s#{k}", domain: "chain", inputs: [{ name: "a", concept: k.zero? ? "start" : "chain#{k}", unit: "" }],
                  output: { name: "o", concept: "chain#{k + 1}", unit: "" }, result: ["add", ["mul", ["n", "2"], ["v", "a"]], ["n", "1"]])
  end
  chain.each { |c| inst2.store.put(c); inst2.store.activate(c.id) }
  pr = Problem.new(goal: { "concept" => "chain12", "unit" => "" }, givens: [{ "concept" => "start", "unit" => "" }])
  cold = (t = cpu; inst2.composer.compose(pr); cpu - t)
  times = Array.new(5) { t = cpu; @r = inst2.composer.compose(pr); cpu - t }
  comp[sz] = { store: sz + 12, compose_cold_cpu_ms: (cold * 1000).round(2), compose_cpu_ms_median: (times.sort[2] * 1000).round(2), edges_scanned: @r.edges, used: @r.used_ids.size,
               result: Canon.json(@r.capsule.result_expr) }
  puts format("compose  store=%-6d 12-step chain  cold %.1f ms (builds graph), warm median %.2f ms, edges scanned %d, reduced to %s", sz + 12, cold * 1000, times.sort[2] * 1000, @r.edges, comp[sz][:result])
  inst2 = caps2 = nil
  GC.start
end
results[:compose] = comp

# ---- 4. dedup -------------------------------------------------------------------------------------
ds, dcaps = build_instance(SIZES[0])
dcaps.each { |c| ds.store.put(c); ds.store.activate(c.id) }
rng = Random.new(99)
disguise_i = 0
disguised = dcaps.sample(200, random: rng).map do |c|
  # same function: local names changed, input order shuffled, algebra rewritten
  ren = c.inputs.each_with_index.to_h { |i, k| [i["name"], "p#{k}"] }
  sub = ren.transform_values { |v| ["v", v] }
  behavioural = (disguise_i += 1).odd?
  # structural disguise: neutral algebra; behavioural disguise: sqrt(x*x) in place of x (equal on the domain, not ring-equal)
  sub[c.input_names[0]] = ["sqrt", ["mul", ["v", "p0"], ["v", "p0"]]] if behavioural
  expr = ["add", ["n", "0"], ["mul", ["n", "1"], Expr.substitute(c.result_expr, sub)]]
  ins = c.inputs.each_with_index.map { |i, k| { name: "p#{k}", concept: i["concept"], unit: "" } }.shuffle(random: rng)
  Capsule.build(lineage: "dup.#{c.lineage}", domain: c.domain, inputs: ins, output: { name: "o", concept: c.output["concept"], unit: "" }, result: expr)
end
kinds = Hash.new(0)
m = measure { disguised.each { |c| kinds[(ds.dedup.find(c)&.kind || :missed)] += 1 } }
fresh = Array.new(200) { |i| gen_capsule(Random.new(5000 + i), 900_000 + i) }
fp = fresh.count { |c| ds.dedup.find(c) }
results[:dedup] = { store: SIZES[0], disguised_found: kinds, false_positive_of_200_fresh: fp, find_us_each: (m[:cpu_s] / 200 * 1e6).round(1) }
puts "dedup    #{kinds.inspect} missed-or-found of 200 disguised; false positives on 200 fresh: #{fp}; #{results[:dedup][:find_us_each]} us/find"

# ---- 5. validation throughput -----------------------------------------------------------------------
vcaps = Array.new(100) { |i| Scenario.with_vectors(gen_capsule(Random.new(70 + i), i), [{}]) rescue nil }.compact
vs = Validator.new(store: Store.new)
vc = Array.new(60) do |i|
  c = gen_capsule(Random.new(300 + i), i)
  env = c.input_names.to_h { |nm| [nm, Rational(3 + i % 5)] }
  vecs = [env, env.transform_values { |v| v + 1 }, env.transform_values { |v| v + 2 }].map { |e| { "in" => e.transform_values { |v| Canon.rat(v) }, "out" => Capsule.fmt(c.run(e).value) } }
  c.with("evidence" => { "vectors" => vecs })
end
ok = 0
mv = measure { vc.each { |c| ok += 1 if vs.validate(c).ok? } }
results[:validation] = { capsules: vc.size, passed: ok, ms_each: (mv[:cpu_s] / vc.size * 1000).round(2), per_second: (vc.size / mv[:cpu_s]).round(0) }
puts format("validate %d capsules (all 8 checks): %d passed, %.2f ms each (%.0f/s)", vc.size, ok, mv[:cpu_s] / vc.size * 1000, vc.size / mv[:cpu_s])
vcaps.clear

# ---- 6. discovery (exact linear algebra over Q) --------------------------------------------------------
rng = Random.new(5)
one = (1..40).map { |i| x = Rational(i, 3); { "in" => { "x" => x.to_s }, "out" => (x**3 - 2 * x + Rational(1, 2)).to_s } }
three = Array.new(60) { d = rng.rand(1..90); c = Rational(rng.rand(30..120), 10); p = Rational(rng.rand(100..220), 100); { "in" => { "d" => d.to_s, "c" => c.to_s, "p" => p.to_s }, "out" => (d * c * p / 100).to_s } }
t1 = median3 { t = cpu; Discoverer.fit(%w[x], one); cpu - t }
t3 = median3 { t = cpu; Discoverer.fit(%w[d c p], three); cpu - t }
results[:discovery] = { one_var_deg3_ms: (t1 * 1000).round(2), three_var_deg3_ms: (t3 * 1000).round(2) }
puts format("discover 1 var deg-3 cubic: %.1f ms | 3 vars deg-3 (20 monomials, exact Q Gauss-Jordan): %.1f ms", t1 * 1000, t3 * 1000)

# ---- 7. synchronisation -----------------------------------------------------------------------------
central = Central.new(quorum: 1)
cl = Instance.new("sync-bench", central_descriptor: central.public_descriptor)
pub = Instance.new("pub-bench", central_descriptor: central.public_descriptor)
central.enroll("pub-bench", pub.public_descriptor, quota: 100_000)
n_pub = QUICK ? 100 : 300
published = 0
mp = measure do
  n_pub.times do |i|
    c = gen_capsule(Random.new(40_000 + i), 40_000 + i)
    env = c.input_names.to_h { |nm| [nm, Rational(2 + i % 4)] }
    ev = (1..3).map { |k| e = env.transform_values { |v| v + k }; { "in" => e.transform_values { |v| Canon.rat(v) }, "out" => Capsule.fmt(c.run(e).value) } }
    c = c.with("evidence" => { "vectors" => ev })
    next unless pub.learn(c).status == :learned
    pub.store.seed_outcomes(c.id, n: 9, ok: 9)
    pub.authorize_sharing(c.id, by: "bench")
    published += 1 if pub.submit_to(central, c.id).published?
  end
end
bytes = JSON.generate(central.pull(since: 0)).bytesize
ms = measure { cl.sync!(central) }
more = 10.times.map { |i| c = gen_capsule(Random.new(90_000 + i), 90_000 + i); env = c.input_names.to_h { |nm| [nm, Rational(3)] }
  ev = (1..3).map { |k| e = env.transform_values { |v| v + k }; { "in" => e.transform_values { |v| Canon.rat(v) }, "out" => Capsule.fmt(c.run(e).value) } }
  c = c.with("evidence" => { "vectors" => ev }); next unless pub.learn(c).status == :learned; pub.store.seed_outcomes(c.id, n: 9, ok: 9); pub.authorize_sharing(c.id, by: "b"); pub.submit_to(central, c.id) }
bytes_delta = JSON.generate(central.pull(since: cl.seq)).bytesize
md = measure { cl.sync!(central) }
results[:sync] = { published: published, submit_pipeline_ms_each: (mp[:cpu_s] / n_pub * 1000).round(2), full_sync_cpu_s: ms[:cpu_s], full_sync_kb: (bytes / 1024.0).round(1),
                   full_sync_entries_per_s: (published / ms[:cpu_s]).round(0), delta_sync_entries: 10, delta_sync_cpu_ms: (md[:cpu_s] * 1000).round(1), delta_sync_kb: (bytes_delta / 1024.0).round(1),
                   converged: central.store.state_root == cl.store.state_root(cl.central_active) }
puts format("sync     %d capsules: submit pipeline %.1f ms each | full pull %.2fs (%.0f KB, %.0f entries/s) | +10 delta %.1f ms (%.1f KB) | converged=%s",
            published, mp[:cpu_s] / n_pub * 1000, ms[:cpu_s], bytes / 1024.0, published / ms[:cpu_s], md[:cpu_s] * 1000, bytes_delta / 1024.0, results[:sync][:converged])

# ---- 8. resource optimiser: deterministic op counts --------------------------------------------------------
oi = Instance.new("ops", central_descriptor: Central.new.public_descriptor, learn_min: 24)
prob = Scenario.area_problem
rng = Random.new(1)
calc = ->(v) { v["length"] * v["width"] }
rows = Array.new(40) do
  vals = { "length" => rng.rand(1..50).to_s, "width" => rng.rand(1..50).to_s }
  o = oi.solve(prob.with_values(vals), calculator: calc, calc_cost: 40)
  [o.strategy, o.ops]
end
memo = oi.solve(prob.with_values("length" => "3", "width" => "4"), calculator: calc)
memo2 = oi.solve(prob.with_values("length" => "3", "width" => "4"), calculator: calc)
results[:optimizer] = { first_call: rows.first, call_24: rows[23], call_30: rows[29], memo_ops: memo2.ops, strategy_sequence: rows.map(&:first).chunk_while { |a, b| a == b }.map { |a| [a.first, a.size] } }
puts "optimize 'area' x40 -> #{results[:optimizer][:strategy_sequence].inspect}; ops: calculate=#{rows.first[1]}  retrieve=#{rows.last[1]}  memo=#{memo2.ops}"

results[:peak_rss_mb] = (rss_kb / 1024.0).round(1)
puts "peak RSS #{results[:peak_rss_mb]} MB"
File.write(File.expand_path("results.json", __dir__), JSON.pretty_generate(results))
puts "wrote bench/results.json"

# ---- markdown report ---------------------------------------------------------------------------------
md = []
md << "# Benchmark results (generated by `ruby bench/benchmark.rb`#{QUICK ? ' --quick' : ''})\n"
md << "Environment: Ruby #{ENVINFO[:ruby]}, #{ENVINFO[:cpu]}, #{ENVINFO[:cores]} core(s), #{ENVINFO[:ram_mb]} MB RAM, YJIT #{ENVINFO[:yjit] ? 'on' : 'off'}. Single-threaded, no GPU, no native extensions.\n"
md << "Times are CPU seconds (`CLOCK_PROCESS_CPUTIME_ID`); `ops` are deterministic AST-node evaluations and identical on every machine.\n"
md << "## Ingest (canonicalise + index + dedup-register)\n\n| capsules | CPU s | µs / capsule | RSS growth MB | KB / capsule |\n|---|---|---|---|---|"
results[:ingest].each { |k, v| md << "| #{k} | #{v[:cpu_s]} | #{v[:per_capsule_us]} | #{v[:rss_delta_mb]} | #{v[:rss_kb_per_capsule]} |" }
r = results[:retrieval]
md << "\n## Retrieval at #{r[:n]} capsules (no embeddings, no LLM)\n\n| operation | p50 µs | p95 µs |\n|---|---|---|"
md << "| exact/adapted `find` | #{r[:exact_find_us_p50]} | #{r[:exact_find_us_p95]} |"
md << "| similar `find` (sparse TF-IDF, miss on output concept) | #{r[:similar_find_us_p50]} | #{r[:similar_find_us_p95]} |"
md << "| `solve` (find + execute) | #{r[:solve_us_p50]} | - |"
md << "\nExact hit rate on 300 queries built from stored capsules: #{(r[:exact_hit_rate] * 100).round}%.\n"
md << "## Composition (Knuth hyper-Dijkstra, 12-step chain hidden in a random store)\n\n| store size | cold ms (builds graph once) | warm median ms | edges scanned | result |\n|---|---|---|---|---|"
results[:compose].each { |k, v| md << "| #{v[:store]} | #{v[:compose_cold_cpu_ms]} | #{v[:compose_cpu_ms_median]} | #{v[:edges_scanned]} | `#{v[:result]}` |" }
d = results[:dedup]
md << "\n## Deduplication (store #{d[:store]}; 200 disguised duplicates, 200 fresh capsules)\n\nFound: #{d[:disguised_found].inspect}; false positives on fresh: #{d[:false_positive_of_200_fresh]}; #{d[:find_us_each]} µs per `find`.\n"
v = results[:validation]
md << "## Validation (all 8 checks)\n\n#{v[:capsules]} capsules, #{v[:passed]} passed, #{v[:ms_each]} ms each (#{v[:per_second]}/s).\n"
x = results[:discovery]
md << "## Discovery (exact Gauss-Jordan over Q)\n\ncubic in 1 variable: #{x[:one_var_deg3_ms]} ms; 3 variables, 20 monomials: #{x[:three_var_deg3_ms]} ms.\n"
sy = results[:sync]
md << "## Synchronisation\n\n#{sy[:published]} capsules published through the full central pipeline (signature, replay, privacy scan, 8 validation checks, dedup, ledger): #{sy[:submit_pipeline_ms_each]} ms each.\nFull pull + verify + local re-validation: #{sy[:full_sync_cpu_s]} s for #{sy[:full_sync_kb]} KB (#{sy[:full_sync_entries_per_s]} entries/s). Delta of #{sy[:delta_sync_entries]} entries: #{sy[:delta_sync_cpu_ms]} ms, #{sy[:delta_sync_kb]} KB. Converged to identical state root: #{sy[:converged]}.\n"
o = results[:optimizer]
md << "## Resource optimiser (deterministic ops)\n\nStrategy sequence over 40 'area' requests: #{o[:strategy_sequence].map { |s, n| "#{s} x#{n}" }.join(' -> ')}. Ops per request: calculate #{o[:first_call][1]}, retrieve #{o[:call_30][1]}, memo #{o[:memo_ops]}.\n"
md << "Peak RSS of the whole benchmark process: #{results[:peak_rss_mb]} MB.\n"
File.write(File.expand_path("RESULTS.md", __dir__), md.join("\n"))
puts "wrote bench/RESULTS.md"
