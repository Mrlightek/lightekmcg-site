# frozen_string_literal: true

require "test_helper"

class NevaehObjectivesTest < ActiveSupport::TestCase
  self.use_transactional_tests = false if respond_to?(:use_transactional_tests=)

  setup do
    @actor = user("admin")
    @other = user("admin")
    @site = website(@actor)
    @outside = website(@other)
    NevaehOs::Dispatch.register!
    @metrics = []
  end

  test "conversation saves a reviewable briefing and resumes a verified plan with different inputs" do
    first = business_records("Initial")
    preview = ask(business_prompt(first), mode: "converse")
    assert_equal "planned", preview["status"]
    assert_equal 2, preview.fetch("steps").size
    assert_not NevaehGoal.exists?(user: @actor)

    goal = start(business_prompt(first))
    finish_step(goal)
    original_run = goal.steps.first.nevaeh_agent_run_id
    original_action = goal.steps.first.nevaeh_agent_run.nevaeh_os_action_id
    NevaehOs::Goals.control!(goal: goal, actor: @actor, operation: "pause")
    NevaehOs::GoalTickJob.perform_now(goal.id)
    assert_equal ["completed", "waiting"], goal.reload.steps.map(&:status)

    second = business_records("Follow-up")
    next_goal = save(business_prompt(second))
    restarted = restart_goals(goal, next_goal)
    assert_equal [goal.id, next_goal.id], restarted.fetch("goals")
    refute_equal Process.pid, restarted.fetch("pid")
    assert_equal original_run, goal.steps.first.reload.nevaeh_agent_run_id
    assert_equal original_action, goal.steps.first.nevaeh_agent_run.nevaeh_os_action_id
    assert_equal %w[reasoned reasoned], modes(goal)
    assert_equal %w[validated_procedure validated_procedure], modes(next_goal)
    assert_equal result(next_goal, "business_brief").fetch("text"),
      NevaehOs::Objectives.result_text(NevaehOs::Goals.receipt(next_goal))
    assert_includes result(next_goal, "business_brief").fetch("text"), "Sales lead ##{second.fetch(:lead).id}"
    assert_includes result(next_goal, "business_brief").fetch("text"), "Marketing slot ##{second.fetch(:slot).id}"
    assert next_goal.steps.all? { |step| step.evidence.dig("result", "metrics", "solver_ms").zero? }
    report("executive_brief", goal, next_goal, restarted)
  end

  test "investigation verifies a missing page using saved publication evidence and rejects stale and inconclusive findings" do
    %w[about services].each { |slug| @site.pages.create!(title: slug.titleize, slug: slug, published: false) }
    first = start(investigation("about"))
    2.times { finish_step(first) }
    assert_equal "The saved CMS page is unpublished.", result(first, "cms_page_diagnosis").fetch("cause")

    changed = start(investigation("services"))
    2.times { finish_step(changed) }
    assert_equal %w[validated_procedure validated_procedure], modes(changed)
    assert_equal @site.pages.find_by!(slug: "services").id, result(changed, "cms_page_diagnosis").fetch("page_id")
    report("website_investigation", first, changed)

    stale = start(investigation("about"))
    finish_step(stale)
    @site.pages.find_by!(slug: "about").update!(published: true)
    finish_step(stale, success: false)
    assert_equal "blocked", stale.reload.status

    unsupported = start(investigation("about"))
    finish_step(unsupported)
    assert_equal "published", result(unsupported, "cms_page_state").fetch("state")
    finish_step(unsupported, success: false)
    assert_equal "blocked", unsupported.reload.status
  end

  test "retained Studio releases produce verified native drafts and drafts cannot be replayed after publishing" do
    configure_website
    design = release_design("Original retained heading")
    alternative = release_design("Alternate retained heading")
    first = save(design_prompt(design, "Campaign first"))
    assert_equal "draft", first.status
    assert_not @site.pages.exists?
    start_goal(first)
    2.times { finish_step(first) }
    draft = result(first, "cms_designed_draft")
    page = @site.pages.find(draft.fetch("page_id"))
    refute page.published?
    assert_equal "Original retained heading", page.sections.order(:position).first.data.fetch("heading")
    assert_equal 4, first.steps.last.evidence.dig("result", "evidence", "cms_designed_draft", "section_count")

    changed = start(design_prompt(alternative, "Campaign variant"))
    2.times { finish_step(changed) }
    assert_equal %w[validated_procedure validated_procedure], modes(changed)
    alternate_page = @site.pages.find(result(changed, "cms_designed_draft").fetch("page_id"))
    assert_equal "Alternate retained heading", alternate_page.sections.order(:position).first.data.fetch("heading")
    verify_native_cms_edit(alternate_page, alternative) unless defined?(ReasoningAcceptance)
    report("cms_draft", first, changed)

    page.update!(published: true)
    replay = start(design_prompt(design, "Campaign first"))
    finish_step(replay)
    finish_step(replay, success: false)
    assert page.reload.published?
    assert_equal 1, @site.pages.where(slug: "campaign-first").count

    revoked = start(design_prompt(design, "After revocation"))
    finish_step(revoked)
    NevaehOs::WebsiteMarketing.configure!(actor: @actor, site_id: @site.id, enabled: false)
    NevaehOs::GoalTickJob.perform_now(revoked.id)
    assert_equal "blocked", revoked.reload.status
    assert_empty NevaehOs::Goals.receipt(first).fetch(:steps).last.fetch(:evidence)
    refute @site.pages.exists?(slug: "after-revocation")
  end

  test "foreign website and design references and direct goal-only execution are denied" do
    reply = ask("Investigate why page /private is not visible on website ##{@outside.id}")
    assert_equal "needs_input", reply["status"]
    assert_nil reply["action_id"]
    configure_website
    design = release_design("Other tenant's design", actor: @other)
    initial = ask(design_prompt(design, "Foreign"))
    assert_raises(ActiveRecord::RecordNotFound) { deliver(NevaehOsAction.find(initial.fetch("action_id"))) }
    refute @site.pages.exists?

    command = NevaehOs::Reasoning.command(site: @site, payload: {
      "objective" => "Read publication state", "targets" => ["cms_page_state"], "inputs" => { "page_slug" => "about" }
    })
    assert_raises(ArgumentError) { NevaehOs::Dispatch.submit!(actor: @actor, command: command, request_key: SecureRandom.uuid) }
  end

  test "workforce tasks show the most recent run and keep the account scope" do
    command = { "kind" => "reasoning" }
    coordinator = NevaehOs::Agents.resolve!("nevaeh", @actor)
    worker = NevaehAgentWorker.create!(user: @actor, nevaeh_os_agent: coordinator, name: "Saved goal task", command: command)
    ready = NevaehAgentWorker.create!(user: @actor, nevaeh_os_agent: worker.nevaeh_os_agent, name: "Unstarted task", command: command)
    NevaehAgentWorker.create!(user: @other, nevaeh_os_agent: NevaehOs::Agents.resolve!("nevaeh", @other), name: "Foreign task", command: command)
    worker.runs.create!(actor: @actor, request_key: SecureRandom.uuid, task_uuid: SecureRandom.uuid, status: "queued")
    worker.runs.create!(actor: @actor, request_key: SecureRandom.uuid, task_uuid: SecureRandom.uuid, status: "blocked", error: "Latest run was blocked")

    tasks = NevaehOs::Workforce.tasks(@actor)
    assert_equal [ready.id, worker.id], tasks.map { |task| task.fetch(:id) }
    assert_equal "ready", tasks.first.fetch(:status)
    assert_equal "blocked", tasks.last.fetch(:status)
    assert_equal "Latest run was blocked", tasks.last.fetch(:error)
  end

  private

  def user(role)
    User.create!(first_name: "Objective", last_name: "Operator", email_address: "#{SecureRandom.hex(8)}@example.test",
      password: "test-only-password", role: role)
  end

  def website(actor)
    DymondSite::Site.create!(tenant: actor, name: "Objective acceptance", host: "#{SecureRandom.hex(8)}.example.test")
  end

  def business_records(name)
    lead = LightekSales::Lead.create!(site: @site, name: name, email: "#{SecureRandom.hex(6)}@example.test", company: "Objective acceptance", owner: @actor)
    campaign_id = LightekMarketing::Campaign.insert_all!([{ site_id: @site.id, name: name }]).rows.first.first
    connection = LightekMarketing::SocialConnection.create!(site: @site, provider: "webhook", account_label: name,
      publish_endpoint: "https://example.test", credential_key: "test-only", enabled: false)
    slot = LightekMarketing::PublicationSlot.create!(site: @site, campaign_id: campaign_id, connection: connection,
      scheduled_by: @actor, request_key: SecureRandom.uuid, content_digest: "b" * 64, scheduled_at: 1.day.from_now)
    { lead: lead, slot: slot }
  end

  def configure_website
    NevaehOs::Workforce.install!(@actor)
    NevaehOs::WebsiteMarketing.configure!(actor: @actor, site_id: @site.id, enabled: true)
  end

  def release_design(heading, actor: @actor)
    studio = LightekDesign::StudioDocument
    record = studio.create!(user: actor, name: heading)
    document = studio.draft(record)
    document["sections"].first["data"]["heading"] = heading
    studio.publish!(record: record, document: document, expected_revision: studio.revision(record))
    record
  end

  def verify_native_cms_edit(page, design)
    original_design = design.reload.settings.deep_dup
    editor = ActionDispatch::Integration::Session.new(Rails.application)
    editor.post("/session", params: { email_address: @actor.email_address, password: "test-only-password" })
    assert editor.response.redirect?, "Expected the CMS editor session to sign in"

    page_path = "/dashboard/pages/#{page.slug}"
    editor.get("#{page_path}/edit", params: { site_id: @site.id })
    assert_equal 200, editor.response.status, "Expected the native CMS page editor"

    section = page.sections.order(:position).first
    section_path = "#{page_path}/sections/#{section.id}"
    editor.get("#{section_path}/edit")
    assert_equal 200, editor.response.status, "Expected the native CMS section editor"
    form = Nokogiri::HTML(editor.response.body).at_css("form[action='#{section_path}']")
    assert form, "Expected an editable CMS section form"
    assert form.at_css("[name='section[data][heading]']"), "Expected the generated heading field"

    heading = "Heading edited in the CMS"
    editor.patch(section_path, params: { section: { data: section.data.merge("heading" => heading) } })
    assert editor.response.redirect?, "Expected the section editor to save the draft"
    assert_equal heading, section.reload.data.fetch("heading")
    refute page.reload.published?
    assert_equal original_design, design.reload.settings
  end

  def business_prompt(records)
    "Review business operations for sales lead ##{records.fetch(:lead).id} and marketing slot ##{records.fetch(:slot).id} and produce an executive briefing"
  end

  def investigation(slug) = "Investigate why page /#{slug} is not visible on our website"
  def design_prompt(design, title) = %(Create a website draft titled "#{title}" using saved design ##{design.id})

  def ask(text, mode: "operate")
    NevaehOs::Conversation.new(actor: @actor, host: @site.host).ask(text: text, request_key: SecureRandom.uuid, mode: mode)
  end

  def save(text)
    reply = ask(text)
    assert_equal "pending", reply["status"], reply.inspect
    action = NevaehOsAction.find(reply.fetch("action_id"))
    deliver(action)
    NevaehGoal.find(action.reload.result.fetch("goal_id"))
  end

  def start_goal(goal) = NevaehOs::Goals.control!(goal: goal, actor: @actor, operation: "start")
  def start(text) = start_goal(save(text))

  def deliver(action)
    event = DymondDispatch::WorkItem.find_by!(subject_type: "NevaehOsAction", subject_id: action.id)
    NevaehOs::Worker.perform(*event.args)
  end

  def finish_step(goal, success: true)
    NevaehOs::GoalTickJob.perform_now(goal.id)
    step = goal.steps.where(status: "running").first
    assert step, goal.reload.error
    NevaehOs::AgentRunJob.perform_now(step.nevaeh_agent_run_id)
    action = step.nevaeh_agent_run.reload.nevaeh_os_action
    assert action, step.nevaeh_agent_run.error
    if defined?(ObjectiveWorkerBenchmark)
      @metrics << ObjectiveWorkerBenchmark.deliver(action)
    else
      deliver(action)
    end
    NevaehOs::GoalTickJob.perform_now(goal.id)
    assert_equal success ? "completed" : "blocked", step.reload.status, [goal.reload.error, action.reload.result].inspect
    assert_equal success ? "committed" : "ineligible", action.reload.result.fetch("reuse_state")
  end

  def result(goal, target)
    step = goal.steps.find { |candidate| candidate.command.fetch("targets").include?(target) }
    step.evidence.fetch("result").fetch("outcome").fetch(target)
  end

  def modes(goal) = goal.reload.steps.map { |step| step.evidence.dig("result", "mode") }

  def report(label, first, changed, restarted = nil)
    assert_equal "completed", first.reload.status
    assert_equal "completed", changed.reload.status
    return unless ENV["NEVAEH_REASONING_BENCHMARK"] == "1"

    stages = [first, changed].map do |goal|
      goal.steps.map do |step|
        metrics = step.evidence.fetch("result").slice("mode", "metrics", "reused_receipt_id")
        action = step.nevaeh_agent_run.nevaeh_os_action_id
        metrics.merge((@metrics + Array(restarted&.fetch("metrics"))).find { |row| row["action"] == action } || {})
      end
    end
    puts JSON.generate(objective: label, first: stages.first, different_inputs: stages.last)
  end

  def restart_goals(first, second)
    skip "Fresh process test needs the standalone PostgreSQL harness" unless defined?(ReasoningAcceptance)

    require "open3"
    support = File.expand_path("../../standalone/support/reasoning_postgres", __dir__)
    environment = { "NEVAEH_OBJECTIVES_SCHEMA" => ActiveRecord::Base.connection.schema_search_path,
      "NEVAEH_OBJECTIVES_ROOT" => Rails.root.to_s }
    stdout, stderr, status = Open3.capture3(environment, RbConfig.ruby, "-I", support,
      File.join(support, "resume_goals.rb"), first.id.to_s, second.id.to_s)
    assert status.success?, "#{stdout}\n#{stderr}"
    JSON.parse(stdout.lines.last)
  end
end
