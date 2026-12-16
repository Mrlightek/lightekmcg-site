# frozen_string_literal: true
module LI
  # Knowledge acquisition: successful procedures, failed approaches, corrections and measured outcomes.
  # Raw observations stay in this object (private, local); only validated capsules enter the store.
  class Acquisition
    Outcome = Struct.new(:status, :capsule, :report, :details)
    attr_reader :observations

    def initialize(store:, validator:, dedup:)
      @store = store
      @validator = validator
      @dedup = dedup
      @obs = Hash.new { |h, k| h[k] = [] }
      @last_fit = {}
      @problems = {}
    end

    def observations_for(problem) = @obs[problem.signature]

    # record a real (private) observation of a solved instance
    def observe(problem, values, result)
      @problems[problem.signature] = problem.reduced
      @obs[problem.signature] << { "in" => values.transform_values { |v| Canon.rat(v) }, "out" => result }
    end

    def record_failure(problem:, approach:, reason:)
      @store.record_failure("problem" => problem.signature, "approach" => approach, "reason" => reason)
    end

    def record_outcome(id, ok:, ops:) = @store.record_outcome(id, ok: ok, ops: ops)

    def learn_capsule(cap)
      rep = @validator.validate(cap, level: :local)
      return Outcome.new(:rejected, nil, rep, rep.reasons) unless rep.ok?
      if (hit = @dedup.find(cap))
        return Outcome.new(:duplicate, @store.fetch(hit.id), rep, "equivalent to #{hit.id[0, 8]} (#{hit.kind})")
      end
      cap = fork_if_needed(cap)
      @store.put(cap)
      @store.activate(cap.id)
      Outcome.new(:learned, cap, rep, nil)
    end

    # Correction / improvement: new version supersedes old only if Evolution proves it is better.
    def evolve(old_id, new_cap)
      old = @store.fetch(old_id) or raise Error, "unknown capsule"
      cap = new_cap.with("supersedes" => old.id, "lineage" => old.lineage, "version" => old.version + 1)
      rep = @validator.validate(cap, level: :local)
      return Outcome.new(:rejected, nil, rep, rep.reasons) unless rep.ok?
      a = Evolution.assess(old, cap, @store.resolver)
      return Outcome.new(:rejected, nil, rep, "not an improvement: #{a.verdict} (#{a.details})") unless a.improvement?
      @store.supersede(cap)
      Outcome.new(:superseded, cap, rep, a.verdict.to_s)
    end

    # Discover a closed form from accumulated observations (exact algebra, no ML).
    def learn_from_observations(problem, lineage:, min_samples: 24, max_degree: 3, tolerance: nil, domain: "learned")
      problem = problem.reduced
      sig = problem.signature
      obs = @obs[sig]
      return Outcome.new(:insufficient, nil, nil, "#{obs.size}/#{min_samples} samples") if obs.size < min_samples
      return Outcome.new(:skipped, nil, nil, "no new data since failed fit") if @last_fit[sig] && obs.size < 2 * @last_fit[sig]
      names = problem.givens.map { |g| g["concept"] }
      fit = Discoverer.fit(names, obs, max_degree: max_degree, tolerance: tolerance)
      fit.failures.each { |f| record_failure(problem: problem, approach: f["approach"], reason: f["reason"]) }
      unless fit.poly
        @last_fit[sig] = obs.size
        return Outcome.new(:failed, nil, nil, fit.failures.last&.fetch("reason"))
      end
      vectors = obs.first(8).map { |o| { "in" => o["in"], "out" => o["out"] } }
      cap = Capsule.build(lineage: lineage, domain: domain,
                          inputs: problem.givens.map { |g| { name: g["concept"], concept: g["concept"], unit: g["unit"] } },
                          output: { name: problem.goal["concept"], concept: problem.goal["concept"], unit: problem.goal["unit"] },
                          result: fit.expr, tags: %w[learned], summary: "discovered from #{obs.size} observations",
                          evidence: { "vectors" => vectors, "outcomes" => { "n" => obs.size, "passes" => obs.size } })
      out = learn_capsule(cap)
      @store.seed_outcomes(out.capsule.id, n: obs.size, ok: obs.size) if out.status == :learned
      out
    end

    private

    def fork_if_needed(cap)
      info = @store.lineage_info(cap.lineage)
      return cap unless info && !info["stack"].empty? && info["stack"].last != cap.id
      cap.with("lineage" => "#{cap.lineage[0, 50]}~#{cap.id[0, 8]}")
    end
  end
end
