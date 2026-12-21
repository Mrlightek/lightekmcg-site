# frozen_string_literal: true

require "test_helper"
require "open3"
require_relative "../support/authenticated_integration_session"
require Rails.root.join("app/services/nevaeh_knowledge/engine").to_s

class NevaehKnowledgeExchangeTest < ActionDispatch::IntegrationTest
  include AuthenticatedIntegrationSession

  PASSWORD = "isolated-knowledge-test"
  EX = NevaehKnowledge::Exchange
  CS = NevaehKnowledge::ClientSession

  setup do
    @previous_vault_key = ENV["LIGHTEK_VAULT_MASTER_KEY"]
    ENV["LIGHTEK_VAULT_MASTER_KEY"] = Base64.strict_encode64(SecureRandom.random_bytes(32))
    @steward = user("super_admin")
    @network, @central_key = EX.create_network!(actor: @steward)
    @clients = Array.new(3) { enroll(user("client")) }
  end

  teardown do
    ENV["LIGHTEK_VAULT_MASTER_KEY"] = @previous_vault_key
  end

  test "three independent clients corroborate and compose shared capsules across persisted checkpoints" do
    a, b, c = @clients
    area = capsule("area", "width", "length", "mul")
    cost = capsule("cost", "area", "unit_price", "mul")
    subtotal = capsule("total", "cost", "tax", "add")

    [ [ area, a, b ], [ cost, b, c ], [ subtotal, c, a ] ].each do |formula, first, second|
      assert_equal "pending", send_capsule(first, formula).status
      assert_equal "published", send_capsule(second, formula).status
    end
    assert_equal "duplicate", send_capsule(c, area).status
    @clients.each do |party|
      cp = read_sync(party)
      assert_equal 3, cp.fetch("seq")
      assert_equal cp, read_sync(party)
    end

    problem = LI::Problem.from("goal" => { "concept" => "total" },
      "givens" => { "width" => "4", "length" => "5", "unit_price" => "2", "tax" => "3" }.map { |name, val| { "concept" => name, "value" => val } })
    result = CS.solve!(actor: b.fetch(:actor), client_key: b.fetch(:client).client_key, problem: problem)
    assert_equal 43, result.value
    assert_equal :compose, result.strategy

    correction = capsule("total", "cost", "tax", "sub")
    correction = correction.with("supersedes" => subtotal.id, "evidence" => correction.evidence.merge(
      "corrections" => [ { "in" => { "cost" => "40", "tax" => "3" }, "out" => "37" } ]))
    assert_equal "published", send_capsule(c, correction).status
    @clients.each { |party| assert_equal 4, read_sync(party).fetch("seq") }
    result = CS.solve!(actor: b.fetch(:actor), client_key: b.fetch(:client).client_key, problem: problem)
    assert_equal 37, result.value

    request_key = SecureRandom.uuid
    entry = EX.rollback!(actor: @steward, network: @network, lineage: "total", request_key: request_key)
    assert_equal entry, EX.rollback!(actor: @steward, network: @network, lineage: "total", request_key: request_key)
    @clients.each { |party| assert_equal 5, read_sync(party).fetch("seq") }
    result = CS.solve!(actor: b.fetch(:actor), client_key: b.fetch(:client).client_key, problem: problem)
    assert_equal 43, result.value
    assert_equal 5, NevaehKnowledge::Entry.where(network_id: @network.id).count
  end

  test "HTTP endpoints enforce membership, exact consent and asymmetric signatures and keep rejected content out of storage" do
    sender, outsider = @clients
    area = capsule("area", "width", "length", "mul")
    envelope = prepare(sender, area)
    path = "/api/nevaeh/knowledge/#{sender.fetch(:client).client_key}"
    foreign = session_for(outsider)
    foreign.get("#{path}/sync", params: { sequence: 0, hash: LI::Ledger::GENESIS })
    assert_equal 404, foreign.response.status
    problem = { goal: { concept: "area" }, givens: [ { concept: "width", value: "2" }, { concept: "length", value: "3" } ] }
    foreign.post("#{path}/solve", params: { problem: problem }, as: :json)
    assert_equal 404, foreign.response.status
    native = session_for(sender)
    native.post("#{path}/solve", params: { problem: problem }, as: :json)
    assert_equal "6", native.response.parsed_body.fetch("value")
    native.post("#{path}/solve", params: { problem: problem.merge(goal: { concept: "area", capability: "cms.publish" }) }, as: :json)
    assert_equal 422, native.response.status
    native.post("#{path}/contributions", params: { envelope: envelope }, as: :json)
    assert_equal "unauthorized", native.response.parsed_body.dig("receipt", "classes", 0)
    malformed = envelope.merge("signature" => "0" * 128)
    EX.approve!(actor: @steward, member: sender.fetch(:member), digest: LI::Canon.digest(malformed))
    native.post("#{path}/contributions", params: { envelope: malformed }, as: :json)
    assert_equal "unauthorized", native.response.parsed_body.dig("receipt", "classes", 0)
    assert_raises(ArgumentError) { NevaehKnowledge::Engine.descriptor("hmac-shared-secret") }

    confidential = in_instance(sender) do |instance|
      data = envelope.fetch("capsule").merge("summary" => "Private client contact client@example.test")
      instance.sign_envelope(data, area.id)
    end
    EX.approve!(actor: @steward, member: sender.fetch(:member), digest: LI::Canon.digest(confidential))
    native.post("#{path}/contributions", params: { envelope: confidential }, as: :json)
    assert_equal "confidential", native.response.parsed_body.dig("receipt", "classes", 0)

    invalid = in_instance(sender) do |instance|
      data = envelope.fetch("capsule").merge("unknown_field" => "unrecognized")
      instance.sign_envelope(data, area.id)
    end
    EX.approve!(actor: @steward, member: sender.fetch(:member), digest: LI::Canon.digest(invalid))
    native.post("#{path}/contributions", params: { envelope: invalid }, as: :json)
    assert_equal "invalid", native.response.parsed_body.dig("receipt", "classes", 0)

    unsafe = in_instance(sender) do |instance|
      procedure = envelope.fetch("capsule").fetch("procedure").merge("result" => [ "unsupported_operation" ])
      formula = area.with("procedure" => procedure)
      instance.sign_envelope(envelope.fetch("capsule").merge("procedure" => procedure), formula.id)
    end
    EX.approve!(actor: @steward, member: sender.fetch(:member), digest: LI::Canon.digest(unsafe))
    native.post("#{path}/contributions", params: { envelope: unsafe }, as: :json)
    assert_equal 202, native.response.status
    record = NevaehKnowledge::Contribution.find_by!(member_id: sender.fetch(:member).id, digest: LI::Canon.digest(unsafe))
    NevaehKnowledgeContributionJob.perform_now(record.id)
    assert_includes record.reload.receipt.fetch("classes"), "malicious"
    assert NevaehKnowledge::Contribution.where(member_id: sender.fetch(:member).id).all.all? { |row| row.envelope.empty? }
    assert_empty NevaehKnowledge::Entry.where(network_id: @network.id)
  end

  test "a queued authorization is rechecked against revocation and retries are idempotent" do
    sender = @clients.first
    envelope = prepare(sender, capsule("area", "width", "length", "mul"))
    EX.approve!(actor: @steward, member: sender.fetch(:member), digest: LI::Canon.digest(envelope))
    record = EX.submit!(actor: sender.fetch(:actor), member: sender.fetch(:member), envelope: envelope)
    assert_equal "queued", record.status
    EX.revoke!(actor: @steward, member: sender.fetch(:member))
    2.times { NevaehKnowledgeContributionJob.perform_now(record.id) }
    assert_equal "unauthorized", record.reload.receipt.fetch("classes").first
    assert_empty record.envelope
    assert_empty NevaehKnowledge::Entry.where(network_id: @network.id)
  end

  test "a failed import cannot advance the persisted checkpoint or install any capsules" do
    a, b, fresh = @clients
    area = capsule("area", "width", "length", "mul")
    assert_equal "pending", send_capsule(a, area).status
    assert_equal "published", send_capsule(b, area).status

    zero = { "seq" => 0, "hash" => LI::Ledger::GENESIS }
    page = @network.with_lock { NevaehKnowledge::Central.new(@network).page(*zero.values_at("seq", "hash")) }
    changed = page.except("signature").merge("root" => LI::Ledger::GENESIS)
    payload = LightekIdentity::Sealed.open(@network.signing_box, context: "nevaeh-knowledge-network:#{@network.key}")
    signer = NevaehKnowledge::Engine.signer(payload.fetch("pem"))
    changed["signature"] = signer.sign(LI::Canon.digest(changed))
    assert_raises(LI::Error) do
      CS.sync!(actor: fresh.fetch(:actor), client_key: fresh.fetch(:client).client_key, page: changed)
    end
    in_instance(fresh) do |instance|
      assert_equal zero, instance.checkpoint
      assert_empty instance.store.active
    end
    assert_equal 1, read_sync(fresh).fetch("seq")
  end

  test "dashboard native chat retrieves an existing persisted LI capsule without Ollama" do
    old = ENV["LLM_ENABLED"]
    party = enroll(@steward)
    formula = capsule("area", "width", "length", "mul")
    in_instance(party) { |local| assert_includes %i[learned duplicate], local.learn(formula).status }
    site = DymondSite::Site.create!(tenant: @steward, name: "Knowledge chat",
      host: "li-chat-#{SecureRandom.hex(6)}.example.test")
    host! site.host
    sign_in_with_password(self, @steward, password: PASSWORD)
    ENV["LLM_ENABLED"] = "false"
    problem = { "goal" => { "concept" => "area" }, "givens" => [
      { "concept" => "width", "value" => "7" }, { "concept" => "length", "value" => "9" }
    ] }
    assert_no_difference "NevaehKnowledge::Entry.count" do
      post "/dashboard/nevaeh/ask", params: {
        q: "/brain li #{JSON.generate(client_key: party.fetch(:client).client_key, problem: problem)}",
        request_key: SecureRandom.uuid, agent: "nevaeh", mode: "converse", page_context: { path: "/dashboard" }
      }, as: :json
      assert_response :ok
      assert_equal "native", response.parsed_body.fetch("provider")
      assert_equal "63", response.parsed_body.dig("brain_result", "value")
      assert_equal false, response.parsed_body.dig("brain_result", "shared")
    end
  ensure
    ENV["LLM_ENABLED"] = old
  end

  test "Studio registry executes native Kaiso calls against the signed in site" do
    party = enroll(@steward)
    formula = capsule("area", "width", "length", "mul")
    in_instance(party) { |local| assert_includes %i[learned duplicate], local.learn(formula).status }
    site = DymondSite::Site.create!(tenant: @steward, name: "Studio brain",
      host: "studio-brain-#{SecureRandom.hex(6)}.example.test")
    host! site.host
    sign_in_with_password(self, @steward, password: PASSWORD)
    root = Rails.root.join("studio-desktop").to_s
    calls = []
    assert_no_difference "DymondBank::Transaction.count" do
      Open3.popen2({ "PYTHONPATH" => root }, "python3", File.join(root, "test/site-brain.py"),
        party.fetch(:client).client_key.to_s) do |writer, reader, process|
        begin
          reader.each_line do |line|
            request = JSON.parse(line)
            calls << request.fetch("capability")
            assert_includes NevaehOs::Brain::CAPABILITIES + [ NevaehOs::ParticipationGoal::CAPABILITY ], calls.last
            post "/api/nevaeh/execute", params: request, as: :json
            assert_response :ok
            writer.puts JSON.generate(response.parsed_body)
            writer.flush
          end
          assert_predicate process.value, :success?
        ensure
          writer.close
        end
      end
    end
    assert_equal NevaehOs::Brain::CAPABILITIES.sort, (calls - [ NevaehOs::ParticipationGoal::CAPABILITY ]).sort
    assert_includes calls, NevaehOs::ParticipationGoal::CAPABILITY
  end

  private

  def user(role)
    User.create!(first_name: "Knowledge", last_name: "Operator",
      email_address: "li-#{SecureRandom.hex(8)}@example.test", role: role, password: PASSWORD)
  end

  def enroll(actor)
    client, pem = CS.create!(actor: actor, network_key: @network.key, central_public_key: @central_key)
    member = EX.enroll!(actor: @steward, network: @network, user: actor, client_key: client.client_key, public_key: pem)
    { actor: actor, client: client, member: member }
  end

  def capsule(output, x, y, operation)
    ports = [ x, y ].map { |term| { "name" => term, "concept" => term } }
    data = LI::Capsule.build(lineage: output, domain: "arithmetic", inputs: ports, output: { "name" => output },
      result: [ operation, [ "v", x ], [ "v", y ] ])
    vectors = (1..5).map do |i|
      vals = { x => i.to_s, y => (i + 2).to_s }
      { "in" => vals, "out" => LI::Capsule.fmt(data.run(vals.transform_values { |v| Rational(v) }).value), "public" => true }
    end
    data.with("evidence" => { "vectors" => vectors })
  end

  def in_instance(party, &block)
    CS.with_instance(actor: party.fetch(:actor), client_key: party.fetch(:client).client_key, &block)
  end

  def prepare(party, formula)
    in_instance(party) do |local|
      if formula.supersedes
        assert_equal :superseded, local.acquisition.evolve(formula.supersedes, formula).status
      else
        assert_includes %i[learned duplicate], local.learn(formula).status
      end
      local.authorize_sharing(formula.id, by: "operator")
      local.public_export(formula.id)
    end
  end

  def send_capsule(party, formula)
    envelope = prepare(party, formula)
    EX.approve!(actor: @steward, member: party.fetch(:member), digest: LI::Canon.digest(envelope))
    first = EX.submit!(actor: party.fetch(:actor), member: party.fetch(:member), envelope: envelope)
    NevaehKnowledgeContributionJob.perform_now(first.id)
    retry_row = EX.submit!(actor: party.fetch(:actor), member: party.fetch(:member), envelope: envelope)
    assert_equal first.id, retry_row.id
    assert_equal first.reload.status, retry_row.status
    retry_row
  end

  def session_for(party)
    actor = party.fetch(:actor)
    ActionDispatch::Integration::Session.new(Rails.application).tap do |session|
      sign_in_with_password(session, actor, password: PASSWORD)
    end
  end

  def read_sync(party)
    checkpoint = in_instance(party) { |local| local.checkpoint }
    client = party.fetch(:client)
    session = session_for(party)
    session.get("/api/nevaeh/knowledge/#{client.client_key}/sync",
      params: { sequence: checkpoint.fetch("seq"), hash: checkpoint.fetch("hash") })
    assert_equal 200, session.response.status
    CS.sync!(actor: party.fetch(:actor), client_key: client.client_key, page: session.response.parsed_body)
  end
end
