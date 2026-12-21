# frozen_string_literal: true

require "net/http"
require "socket"
require "tmpdir"
require_relative "nevaeh_live_boot"
require_relative "nevaeh_knowledge_live" if ENV["NEVAEH_LIVE_KNOWLEDGE"] == "1"

class NevaehLiveAcceptance
  include NevaehKnowledgeLive if defined?(NevaehKnowledgeLive)

  PASSWORD = "isolated-nevaeh-release-test"

  def run
    Dir.mktmpdir("nevaeh-live") do |dir|
      @dir = dir
      ENV["LIGHTEK_VAULT_MASTER_KEY"] = Base64.strict_encode64(SecureRandom.random_bytes(32))
      ENV["NEVAEH_LIVE_QUEUE_METRICS"] = File.join(dir, "queue.jsonl")
      @http_samples = []
      @cookies = {}
      @actor = User.create!(first_name: "Release", last_name: "Operator", role: "admin",
        email_address: "release-#{SecureRandom.hex(8)}@example.test", password: PASSWORD)
      @site = DymondSite::Site.create!(tenant: @actor, name: "Release acceptance", host: "release-#{SecureRandom.hex(8)}.example.test")
      secret = LightekIdentity::Mfa.begin!(@actor)
      code = LightekIdentity::Mfa.code(secret, Time.current.to_i / 30)
      recovery = LightekIdentity::Mfa.verify!(@actor, code, enrolling: true).first
      listener = TCPServer.new("127.0.0.1", 0)
      @port = listener.addr[1]
      listener.close
      @web = Process.spawn("bundle", "exec", "puma", "-b", "tcp://127.0.0.1:#{@port}",
        "test/acceptance/nevaeh_live.ru", out: log("puma"), err: [ :child, :out ])
      start_worker
      wait_for("Puma startup") do
        begin
          request(:get, "/session/new").code.to_i == 200
        rescue Errno::ECONNREFUSED, EOFError
          false
        end
      end
      check(request(:post, "/session", email_address: @actor.email_address, password: PASSWORD)["location"].to_s.end_with?("/identity/challenge"), "MFA challenge was required")
      check(request(:post, "/identity/challenge", otp: recovery).code.to_i == 302, "MFA request redirected")
      check(@actor.sessions.where.not(mfa_verified_at: nil).exists?, "MFA session was verified")
      @site.pages.create!(title: "Original", slug: "original", published: false)
      @site.pages.create!(title: "Follow-up", slug: "follow-up", published: false)
      first = save("Investigate why page /original is not visible on our website")
      control(first, "start")
      tick_until(first, "checkpoint") { first.steps.first.status == "completed" }
      checkpoint = first.steps.first.nevaeh_agent_run
      check(checkpoint.nevaeh_os_action.result["reuse_state"] == "committed", "checkpoint evidence committed")
      check(first.steps.last.status == "waiting", "dependent step waiting at restart")

      old_worker = @worker
      stop(@worker)
      @worker = nil
      NevaehOs::GoalTickJob.perform_later(first.id)
      queue = Sidekiq::Queue.new("default")
      check(queue.any? { |entry| entry.display_class == "NevaehOs::GoalTickJob" }, "checkpoint tick persisted in Redis")
      sleep 0.3
      start_worker
      tick_until(first, "resumed goal") { first.status == "completed" }
      check(first.steps.first.nevaeh_agent_run_id == checkpoint.id, "committed checkpoint was not rerun")
      check(first.steps.first.nevaeh_agent_run.nevaeh_os_action_id == checkpoint.nevaeh_os_action_id, "checkpoint action unchanged")

      following = save("Investigate why page /follow-up is not visible on our website")
      control(following, "start")
      tick_until(following, "changed-input goal") { following.status == "completed" }
      verify_goal(first, "reasoned")
      verify_goal(following, "validated_procedure")
      accepted = JSON.parse(request(:get, "/dashboard/nevaeh/workforce").body).fetch("goals")
        .find { |row| row.fetch("id") == following.id }
      check(accepted.dig("result", "text").present?, "goal outcome returned over HTTP")
      native_draft = verify_cms
      briefing = verify_briefing
      metrics = File.readlines(ENV.fetch("NEVAEH_LIVE_QUEUE_METRICS")).map { |line| JSON.parse(line) }
      relevant = metrics.select { |row| row.fetch("job").match?(/GoalTickJob|AgentRunJob|PerformWorkItemJob/) }
      check(relevant.any? { |row| row["pid"] == old_worker }, "first worker completed queue work")
      check(relevant.any? { |row| row["pid"] == @worker && row["wait_ms"] >= 300 }, "replacement worker drained Redis backlog")
      resumed_worker = @worker
      workflow_http = summarize(@http_samples)
      knowledge = verify_live_knowledge if respond_to?(:verify_live_knowledge, true)
      puts JSON.pretty_generate(knowledge: knowledge, old_worker: old_worker, new_worker: resumed_worker, checkpoint_run: checkpoint.id,
        checkpoint_action: checkpoint.nevaeh_os_action_id, first_goal: first.id, reused_goal: following.id,
        cms_page: native_draft.id, cms_published: native_draft.published?, briefing_goal: briefing.id,
        http: workflow_http, queue_wait: summarize(relevant.pluck("wait_ms")),
        worker_time: summarize(relevant.pluck("run_ms")))
    rescue StandardError => error
      warn error.message
      %w[puma worker].each do |name|
        path = log(name)
        warn File.readlines(path).last(27).join if File.file?(path)
      end
      raise
    ensure
      stop(@worker)
      stop(@web)
    end
  end

  private

  def log(name) = File.join(@dir, "#{name}.log")
  def start_worker
    @worker = Process.spawn("bundle", "exec", "sidekiq", "-r", "./test/acceptance/nevaeh_live_boot.rb",
      "-q", "default", "-c", "1", out: [ log("worker"), "a" ], err: [ :child, :out ])
  end

  def stop(pid)
    return unless pid

    Process.kill("TERM", pid)
    wait_for("process shutdown", seconds: 35) { Process.waitpid(pid, Process::WNOHANG) }
  rescue Errno::ESRCH, Errno::ECHILD
    nil
  end

  def check(condition, message)
    raise "Failed: #{message}" unless condition
  end

  def wait_for(label, seconds: 75)
    deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + seconds
    loop do
      value = yield
      return value if value
      raise "Timed out: #{label}" if Process.clock_gettime(Process::CLOCK_MONOTONIC) >= deadline

      sleep 0.2
    end
  end

  def request(verb, path, **body)
    type = { get: Net::HTTP::Get, post: Net::HTTP::Post, patch: Net::HTTP::Patch }.fetch(verb)
    message = type.new(path)
    message["Host"] = @site.host
    message["Cookie"] = @cookies.map { |key, value| "#{key}=#{value}" }.join("; ")
    unless verb == :get
      message["Content-Type"] = "application/json"
      message.body = JSON.generate(body)
    end
    start = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    response = Net::HTTP.start("127.0.0.1", @port, open_timeout: 2, read_timeout: 15) { |http| http.request(message) }
    @http_samples << (Process.clock_gettime(Process::CLOCK_MONOTONIC) - start) * 1000
    response.get_fields("set-cookie").to_a.each do |cookie|
      name, value = cookie.split(";", 2).first.split("=", 2)
      @cookies[name] = value
    end
    response
  end

  def ask(prompt)
    response = request(:post, "/dashboard/nevaeh/ask", q: prompt, request_key: SecureRandom.uuid, mode: "operate")
    check(response.code.to_i == 200, "Nevaeh ask HTTP #{response.code}")
    id = JSON.parse(response.body).fetch("action_id")
    wait_for("operating action #{id}") do
      row = NevaehOsAction.find(id)
      raise row.error if row.status == "failed"

      row if row.status == "completed"
    end
  end

  def save(prompt) = NevaehGoal.find(ask(prompt).result.fetch("goal_id"))
  def control(goal, operation) = ask("/goal #{operation} #{goal.id}")

  def tick_until(goal, label)
    next_tick = 0
    wait_for(label) do
      goal.reload
      raise goal.error if goal.status == "blocked"
      next true if yield

      now = Process.clock_gettime(Process::CLOCK_MONOTONIC)
      if now > next_tick
        NevaehOs::GoalTickJob.perform_later(goal.id)
        next_tick = now + 1.5
      end
      false
    end
  end

  def verify_goal(goal, mode)
    goal.steps.each do |step|
      result = step.evidence.fetch("result")
      check(result["mode"] == mode, "goal #{goal.id} step #{step.key} used #{mode}")
      if mode == "validated_procedure"
        check(result.dig("metrics", "solver_ms").zero?, "reuse did not call the solver")
      end
    end
  end

  def verify_cms
    NevaehOs::Workforce.install!(@actor)
    NevaehOs::WebsiteMarketing.configure!(actor: @actor, site_id: @site.id, enabled: true)
    studio = LightekDesign::StudioDocument
    design = studio.create!(user: @actor, name: "Release source heading")
    source = studio.draft(design)
    source.fetch("sections").first.fetch("data")["heading"] = "Release source heading"
    studio.publish!(record: design, document: source, expected_revision: studio.revision(design))
    baseline = design.reload.settings.deep_dup
    goal = save(%(Create a website draft titled "Release preview" using saved design ##{design.id}))
    control(goal, "start")
    tick_until(goal, "CMS draft goal") { goal.status == "completed" }
    verify_goal(goal, "reasoned")
    evidence = goal.steps.last.evidence.dig("result", "outcome", "cms_designed_draft")
    page = @site.pages.find(evidence.fetch("page_id"))
    check(!page.published?, "generated CMS draft is unpublished")
    section = page.sections.order(:position).first
    check(section.data["heading"] == "Release source heading", "draft retained the Studio heading")
    check(request(:get, "/dashboard/pages/#{page.slug}/edit?site_id=#{@site.id}").code.to_i == 200,
      "native page editor opened over HTTP")
    editor = "/dashboard/pages/#{page.slug}/sections/#{section.id}"
    check(request(:get, "#{editor}/edit").code.to_i == 200, "native section editor opened over HTTP")
    heading = "Edited in live CMS acceptance"
    response = request(:patch, editor, section: { data: section.data.merge("heading" => heading) })
    check(response.code.to_i.between?(300, 399), "native section edit redirected after save")
    check(section.reload.data["heading"] == heading, "native section edit committed")
    check(!page.reload.published? && design.reload.settings == baseline, "edit preserved draft state and original Studio release")
    page
  end

  def verify_briefing
    lead = LightekSales::Lead.create!(site: @site, name: "Release lead", email: "lead@example.test",
      company: @site.name, owner: @actor)
    campaign_id = LightekMarketing::Campaign.insert_all!([ { site_id: @site.id, name: "Release campaign" } ]).rows.first.first
    connection = LightekMarketing::SocialConnection.create!(site: @site, provider: "webhook", account_label: "Release",
      publish_endpoint: "https://example.test", credential_key: "isolated-test", enabled: false)
    slot = LightekMarketing::PublicationSlot.create!(site: @site, campaign_id: campaign_id, connection: connection,
      scheduled_by: @actor, request_key: SecureRandom.uuid, content_digest: "b" * 64, scheduled_at: 1.day.from_now)
    goal = save("Review business operations for sales lead ##{lead.id} and marketing slot ##{slot.id} and produce an executive briefing")
    control(goal, "start")
    tick_until(goal, "business briefing") { goal.status == "completed" }
    verify_goal(goal, "reasoned")
    briefing = goal.steps.last.evidence.dig("result", "outcome", "business_brief", "text")
    check(briefing&.include?("Sales lead ##{lead.id}") && briefing.include?("Marketing slot ##{slot.id}"),
      "briefing cites the authorized live CRM and marketing rows")
    goal
  end

  def summarize(values)
    check(values.any?, "timing samples exist")
    sorted = values.sort
    { count: values.size, median_ms: sorted[(sorted.size - 1) / 2].round(2), max_ms: sorted.last.round(2) }
  end
end

require "sidekiq/api"
NevaehLiveAcceptance.new.run
