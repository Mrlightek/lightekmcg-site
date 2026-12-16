# frozen_string_literal: true

require "open3"
require Rails.root.join("app/services/nevaeh_knowledge/engine").to_s
require Rails.root.join("vendor/lightek_intelligence/lib/li/scenario").to_s

module NevaehKnowledgeLive
  EX = NevaehKnowledge::Exchange
  CLIENT = NevaehKnowledge::ClientSession

  def verify_live_knowledge
    before_http = @http_samples.size
    owner = User.create!(first_name: "LI", last_name: "Steward", role: "super_admin",
      email_address: "li-steward-#{SecureRandom.hex(8)}@example.test", password: self.class::PASSWORD)
    network, public_key = EX.create_network!(actor: owner)
    parties = Array.new(3) { knowledge_party(network, public_key, owner) }
    width, length, price, fee = %w[width length price fee].map { |name| LI::Scenario.port(name) }
    area = LI::Scenario.cap("area", [ width, length ], LI::Scenario.port("area"), [ "mul", [ "v", "width" ], [ "v", "length" ] ])
    cost = LI::Scenario.cap("cost", [ LI::Scenario.port("area"), price ], LI::Scenario.port("cost"), [ "mul", [ "v", "area" ], [ "v", "price" ] ])
    total = LI::Scenario.cap("total", [ LI::Scenario.port("cost"), fee ], LI::Scenario.port("total"), [ "add", [ "v", "cost" ], [ "v", "fee" ] ])
    formulas = [ area, cost, total ].map do |capsule|
      LI::Scenario.with_vectors(capsule, (1..4).map { |i| capsule.input_names.zip([ i, i + 1 ]).to_h })
    end
    first_discovery, first_envelope = knowledge_discover(parties.first, formulas.first, seed: 21)
    prior_worker = @worker
    stop(@worker)
    @worker = nil
    first = knowledge_submit(parties.first, first_envelope, owner)
    check(first.fetch("status") == "queued", "LI contribution durably queued while worker was down")
    sleep 0.3
    start_worker
    check(knowledge_wait(parties.first, first.fetch("digest")) == "pending", "replacement worker validated and retained the first vote")
    discoveries = [ first_discovery ]
    formulas.each_with_index do |formula, index|
      if index.positive?
        found, envelope = knowledge_discover(parties[index], formula, seed: 21 + index)
        discoveries << found
        item = knowledge_submit(parties[index], envelope, owner)
        check(knowledge_wait(parties[index], item.fetch("digest")) == "pending", "one signed contribution awaits corroboration")
      end
      peer = parties[(index + 1) % parties.size]
      item = knowledge_submit(peer, knowledge_envelope(peer, formula), owner)
      check(knowledge_wait(peer, item.fetch("digest")) == "published", "second independent client promoted contribution")
    end
    replay = knowledge_submit(parties.first, first_envelope, owner, approve: false)
    check(replay.fetch("digest") == first.fetch("digest") && replay.fetch("status") == "pending", "HTTP retries retain the same vote")
    checkpoints = parties.map { |party| knowledge_sync_process(party) }
    check(checkpoints.map { |row| row.fetch("checkpoint") }.uniq.size == 1, "the three fresh client processes converged")
    check(checkpoints.map { |row| row.fetch("pid") }.uniq.size == 3, "clients applied the signed releases in independent processes")
    composed, composition_ms = knowledge_solve(parties[1], length: "5")
    reused, reuse_ms = knowledge_solve(parties[1], length: "6")
    check(composed.values_at("value", "strategy") == %w[43 compose],
      "cross-client composition calculated from all three contributed formulas")
    check(reused.values_at("value", "strategy") == %w[51 retrieve],
      "changed input reused the retained composite")

    correction = LI::Scenario.with_vectors(
      LI::Scenario.cap("total", [ LI::Scenario.port("cost"), fee ], LI::Scenario.port("total"), [ "sub", [ "v", "cost" ], [ "v", "fee" ] ]),
      [ { "cost" => 10, "fee" => 2 }, { "cost" => 12, "fee" => 3 }, { "cost" => 15, "fee" => 4 } ])
    correction = correction.with("supersedes" => discoveries.last.id,
      "evidence" => correction.evidence.merge("corrections" => [ { "in" => { "cost" => "40", "fee" => "3" }, "out" => "37" } ]))
    item = knowledge_submit(parties.last, knowledge_envelope(parties.last, correction), owner)
    check(knowledge_wait(parties.last, item.fetch("digest")) == "published", "steward-approved correction published")
    parties.each { |party| knowledge_sync(party) }
    check(knowledge_solve(parties[1], length: "5").first.fetch("value") == "37",
      "the correction invalidated the stale composite")
    request_key = SecureRandom.uuid
    EX.rollback!(actor: owner, network: network, lineage: "total", request_key: request_key)
    EX.rollback!(actor: owner, network: network, lineage: "total", request_key: request_key)
    parties.each { |party| knowledge_sync(party) }
    check(knowledge_solve(parties[1], length: "5").first.fetch("value") == "43",
      "the signed rollback restored the previous version without a duplicate release")
    jobs = File.readlines(ENV.fetch("NEVAEH_LIVE_QUEUE_METRICS")).map { |line| JSON.parse(line) }
      .select { |line| line["job"] == "NevaehKnowledgeContributionJob" }
    check(jobs.size == 7 && jobs.all? { |job| job["pid"] == @worker }, "all accepted work executed on the replacement Sidekiq process")
    { clients: checkpoints.map { |e| e.fetch("pid") }, worker_before: prior_worker, worker_after: @worker,
      http: summarize(@http_samples.drop(before_http)), queue_wait: summarize(jobs.pluck("wait_ms")), worker: summarize(jobs.pluck("run_ms")),
      postgres: summarize(jobs.pluck("db_ms")), releases: NevaehKnowledge::Entry.where(network_id: network.id).count,
      compose: { http_ms: composition_ms, operations: composed.fetch("operations") },
      retrieve: { http_ms: reuse_ms, operations: reused.fetch("operations") } }
  end

  private

  def knowledge_party(network, public_key, steward)
    actor = User.create!(first_name: "Knowledge", last_name: "Client", role: "client",
      email_address: "li-live-#{SecureRandom.hex(8)}@example.test", password: self.class::PASSWORD)
    site = DymondSite::Site.create!(tenant: actor, name: "LI acceptance", host: "li-#{SecureRandom.hex(8)}.example.test")
    local, pem = CLIENT.create!(actor: actor, network_key: network.key, central_public_key: public_key)
    member = EX.enroll!(actor: steward, network: network, user: actor, client_key: local.client_key, public_key: pem)
    { actor: actor, key: local.client_key, site: site, member: member, cookies: {} }
  end

  def knowledge_envelope(party, formula)
    CLIENT.with_instance(actor: party.fetch(:actor), client_key: party.fetch(:key)) do |client|
      status = if formula.supersedes
        client.acquisition.evolve(formula.supersedes, formula).status
      else
        client.learn(formula).status
      end
      check(%i[learned superseded duplicate].include?(status), "local acquisition validated the formula")
      client.authorize_sharing(formula.id, by: "local test operator")
      client.public_export(formula.id)
    end
  end

  def knowledge_discover(party, reference, seed:)
    problem = LI::Problem.from("goal" => reference.output, "givens" => reference.inputs)
    rng = Random.new(seed)
    CLIENT.with_instance(actor: party.fetch(:actor), client_key: party.fetch(:key)) do |client|
      30.times do
        values = reference.input_names.to_h { |name| [ name, rng.rand(11..100) ] }
        client.acquisition.observe(problem, values, LI::Capsule.fmt(reference.run(values).value))
      end
    end
    # Reopen the client to verify that acquisition uses observations read back
    # from its own sealed PostgreSQL state.
    CLIENT.with_instance(actor: party.fetch(:actor), client_key: party.fetch(:key)) do |client|
      found = client.acquisition.learn_from_observations(problem, lineage: reference.lineage)
      check(found.status == :learned, "client discovered #{reference.lineage} from persisted private observations")
      client.authorize_sharing(found.capsule.id, by: "local test operator")
      envelope = client.public_export(found.capsule.id)
      check(!envelope.fetch("capsule").fetch("evidence").key?("outcomes"), "private outcome counts stayed local")
      [ found.capsule, envelope ]
    end
  end

  def knowledge_http(party, verb, endpoint, **params)
    previous = [ @site, @cookies ]
    @site, @cookies = party.values_at(:site, :cookies)
    if @cookies.empty?
      login = request(:post, "/session", email_address: party.fetch(:actor).email_address, password: self.class::PASSWORD)
      check(login.code.to_i == 302, "independent client signed in")
    end
    response = request(verb, "/api/nevaeh/knowledge/#{party.fetch(:key)}/#{endpoint}", **params)
    check([ 200, 202 ].include?(response.code.to_i), "LI HTTP #{endpoint} returned #{response.code}")
    JSON.parse(response.body)
  ensure
    @site, @cookies = previous
  end

  def knowledge_submit(party, envelope, steward, approve: true)
    EX.approve!(actor: steward, member: party.fetch(:member), digest: LI::Canon.digest(envelope)) if approve
    knowledge_http(party, :post, "contributions", envelope: envelope)
  end

  def knowledge_wait(party, digest)
    wait_for("LI contribution") do
      value = knowledge_http(party, :get, "contributions/#{digest}").fetch("status")
      value unless value == "queued"
    end
  end

  def knowledge_page(party)
    checkpoint = CLIENT.with_instance(actor: party.fetch(:actor), client_key: party.fetch(:key)) { |local| local.checkpoint }
    knowledge_http(party, :get, "sync?#{URI.encode_www_form(sequence: checkpoint.fetch("seq"), hash: checkpoint.fetch("hash"))}")
  end

  def knowledge_solve(party, length:)
    givens = { "length" => length, "width" => "4", "price" => "2", "fee" => "3" }
      .map { |concept, value| { "concept" => concept, "value" => value } }
    outcome = knowledge_http(party, :post, "solve", problem: { "goal" => { "concept" => "total" }, "givens" => givens })
    [ outcome, @http_samples.last.round(2) ]
  end

  def knowledge_sync(party)
    CLIENT.sync!(actor: party.fetch(:actor), client_key: party.fetch(:key), page: knowledge_page(party))
  end

  def knowledge_sync_process(party)
    stdout, stderr, status = Open3.capture3("bundle", "exec", "rails", "runner", "test/acceptance/nevaeh_knowledge_client.rb",
      party.fetch(:actor).id.to_s, party.fetch(:key), stdin_data: JSON.generate(knowledge_page(party)))
    raise stderr unless status.success?

    JSON.parse(stdout.lines.last)
  end
end
