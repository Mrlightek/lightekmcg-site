# frozen_string_literal: true

require "test_helper"

class NevaehReasoningTest < ActiveSupport::TestCase
  self.use_transactional_tests = false if respond_to?(:use_transactional_tests=)

  setup do
    @actor, @other = 2.times.map do
      User.create!(first_name: "Nevaeh", last_name: "Operator", email_address: "reasoning-#{SecureRandom.hex(6)}@example.test",
        password: "reasoning-test-password", role: "admin")
    end
    @site = create_site(@actor)
    @other_site = create_site(@other)
    NevaehOs::Dispatch.register!
    %w[lookup resources].each do |name|
      slug = "studio.workspace.library.#{name}"
      NevaehCapability.find_or_create_by!(slug: slug) do |record|
        record.assign_attributes(name: slug, domain: "studio", handler: "Studio::Workers::Workspace",
          intent_name: slug.tr(".", "_"), queue: "default", priority: 5, enabled: true, gatekeeper_capability: slug)
      end
    end
    @component = studio("put", { "kind" => "hairstyle", "name" => "Afro", "data" => { "key" => "natural_afro" } })
  end

  teardown do
    owners = [@actor&.id, @other&.id].compact
    NevaehOsAction.where(user_id: owners).delete_all
    StudioAsset.where(owner_id: owners).delete_all
    [@site, @other_site].compact.each do |site|
      DymondSite::Page.where(site_id: site.id).delete_all
      site.destroy!
    end
    [@actor, @other].compact.each(&:destroy!)
  end

  test "cold reasoning, exact outcome reuse and changed-input procedure reuse use real Studio and CMS records" do
    initial = execute(command)
    assert_equal "reasoned", initial.fetch("mode")
    assert_equal %w[draft_page studio_assembly studio_resource], initial.fetch("evidence").keys.sort
    assert_equal 3, initial.dig("trace", "operations").count { |step| step["status"] == "executed" }
    page_id = initial.dig("outcome", "draft_page", "page_id")
    assembly_id = initial.dig("outcome", "studio_assembly", "id")
    assert_equal false, @site.pages.find(page_id).published?
    assert_equal @component["id"], studio("get", { "id" => assembly_id }).dig("data", "parts", "hair", "id")

    repeated = execute(command)
    assert_equal "validated_outcome", repeated["mode"]
    assert_equal 0, repeated.dig("metrics", "solver_ms")
    assert_equal 0, repeated.dig("metrics", "execution_ms")
    assert_equal initial["outcome"], repeated["outcome"]

    studio("put", { "id" => @component["id"], "revision" => 1, "kind" => "hairstyle",
      "name" => "Braids", "data" => { "key" => "braids" } })
    variant = execute(command(slug: "studio-variant", name: "Second assembly"))
    assert_equal "validated_procedure", variant["mode"]
    assert_equal 0, variant.dig("metrics", "solver_ms")
    assert_equal 2, variant.dig("evidence", "studio_assembly", "components", "hair", "revision")
    assert_equal 1, studio("get", { "id" => assembly_id }).dig("data", "parts", "hair", "revision")
    assert_equal 2, @site.pages.where(slug: %w[studio-draft studio-variant]).count
    assert_equal 2, StudioAsset.where(owner: @actor, site: @site, kind: "resource").where("metadata ->> 'resource_kind' = 'assembly'").count

    if ENV["NEVAEH_REASONING_BENCHMARK"] == "1"
      puts JSON.generate({ initial: @benchmark_layers[-3], exact: @benchmark_layers[-2], variant: @benchmark_layers[-1] })
    end
  end

  test "foreign Studio input rolls back a CMS draft and failed runs cannot be reused" do
    foreign = studio("put", { "kind" => "component", "name" => "Other account", "data" => {} }, actor: @other, site: @other_site)
    failed = execute(command(component: foreign["id"]), expected: false)
    assert_equal "reasoned", failed["mode"]
    assert_empty failed["outcome"]
    refute @site.pages.exists?(slug: "studio-draft")
    refute StudioAsset.where(owner: @actor, site: @site).where("metadata ->> 'resource_kind' = 'assembly'").exists?

    retry_result = execute(command)
    assert_equal "reasoned", retry_result["mode"]
    assert_nil retry_result["reused_receipt_id"]
  end

  test "host-bound command and authorization are enforced again on reuse" do
    initial = execute(command)
    assert_equal "reasoned", initial["mode"]
    assert_raises(ActiveRecord::RecordNotFound) { NevaehOs::Reasoning.authorize!(@other, command) }
    assert_raises(ArgumentError) do
      NevaehOs::Reasoning.command(site: @site, payload: command.slice("objective", "targets", "inputs").merge("site_id" => @other_site.id))
    end

    page = @site.pages.find(initial.dig("outcome", "draft_page", "page_id"))
    page.update!(published: true)
    stale = execute(command, expected: false)
    assert_equal "validated_procedure", stale["mode"]
    assert_empty stale["outcome"]
    assert page.reload.published?
    assert_equal 1, @site.pages.where(slug: "studio-draft").count
    fresh = execute(command(slug: "still-a-draft"))
    assert_equal "validated_procedure", fresh["mode"]
    refute @site.pages.find(fresh.dig("outcome", "draft_page", "page_id")).published?
    assert page.reload.published?
  end

  test "disabled existing capability blocks replay and rejects arbitrary operations" do
    execute(command)
    capability = NevaehCapability.find_by!(slug: "studio.workspace.library.lookup")
    capability.update!(enabled: false)
    assert_raises(ArgumentError) { NevaehOs::Reasoning.authorize!(@actor, command) }
    assert_raises(Gatekeeper::AuthorizationDenied) { execute(command) }
    assert_raises(Gatekeeper::AuthorizationDenied) { execute(command(slug: "forbidden-replay")) }
    refute @site.pages.exists?(slug: "forbidden-replay")
    assert_raises(ArgumentError) do
      NevaehOs::Reasoning.command(site: @site, payload: { "objective" => "Run arbitrary code", "targets" => ["eval"], "inputs" => {} })
    end
  ensure
    capability&.update!(enabled: true)
  end

  test "an external validator rejects executed writes without creating reusable knowledge" do
    invalidated = 0
    reject_draft = lambda do |*args|
      if args.last[:sql].start_with?('INSERT INTO "studio_assets"')
        invalidated += @site.pages.where(slug: "studio-draft").update_all(published: true)
      end
    end
    failed = ActiveSupport::Notifications.subscribed(reject_draft, "sql.active_record") do
      execute(command, expected: false)
    end

    assert_equal 1, invalidated, "the page must exist before external validation"
    assert_equal 3, failed.dig("trace", "operations").count { |step| step["status"] == "executed" }
    assert_equal "rolled_back", failed.dig("trace", "disposition")
    assert_equal "ineligible", failed["reuse_state"]
    assert_nil failed["procedure"]
    assert_empty failed["outcome"]
    assert_empty failed["evidence"]
    refute @site.pages.exists?(slug: "studio-draft")
    refute StudioAsset.where(owner: @actor, site: @site).where("metadata ->> 'resource_kind' = 'assembly'").exists?
    assert_equal "reasoned", execute(command)["mode"]
  end

  test "a pending commit cannot feed retrieval within its transaction and rollback never promotes it" do
    first_id = nil
    NevaehOsAction.transaction do
      first = execute(resource_command, reuse_state: "pending_commit")
      first_id = @last_action.id
      assert_equal "reasoned", first["mode"]
      second = execute(resource_command, reuse_state: "pending_commit")
      assert_equal "reasoned", second["mode"]
      assert_nil second["reused_receipt_id"]
      raise ActiveRecord::Rollback
    end
    refute NevaehOsAction.exists?(first_id)
    assert_equal "reasoned", execute(resource_command)["mode"]
  end

  test "a non-joinable outer transaction leaves reuse pending until a committed redelivery" do
    first = nil
    NevaehOsAction.transaction(joinable: false) do
      execute(resource_command, reuse_state: "pending_commit")
      first = @last_action
    end
    assert_equal "pending_commit", first.reload.result["reuse_state"]
    assert_equal "committed", NevaehOs::Worker.perform("execute", "action_id" => first.id)["reuse_state"]
    assert_equal first.id, execute(resource_command)["reused_receipt_id"]
  end

  test "indexed pagination finds an older applicable procedure after newer incompatible receipts" do
    original = execute(resource_command)
    source_id = @last_action.id
    wrong_procedure = original.merge("procedure" => original.fetch("procedure").map { |step| step.merge("op" => "unsupported") })
    invalid_command = resource_command.merge("inputs" => { "resource_id" => "12345" })
    19.times do
      NevaehOsAction.create!(user: @actor, command: invalid_command, request_key: SecureRandom.uuid,
        status: "completed", result: wrong_procedure)
    end
    foreign_receipts = [
      [@actor, invalid_command.merge("site_id" => @other_site.id)],
      [@other, invalid_command]
    ]
    foreign_receipts.each do |owner, stored_command|
      NevaehOsAction.create!(user: owner, command: stored_command, request_key: SecureRandom.uuid,
        status: "completed", result: original)
    end
    second = studio("put", { "kind" => "component", "name" => "Second resource", "data" => {} })
    queries = []
    track_queries = ->(*args) do
      payload = args.last
      queries << payload.slice(:sql, :binds) if payload[:sql].include?('ORDER BY "nevaeh_os_actions"')
    end
    replayed = ActiveSupport::Notifications.subscribed(track_queries, "sql.active_record") do
      execute(resource_command(second.fetch("id")))
    end

    assert_equal "validated_procedure", replayed["mode"]
    assert_equal source_id, replayed["reused_receipt_id"]
    assert_equal second.fetch("id"), replayed.dig("outcome", "studio_resource", "id")
    assert queries.any? { |query| query.fetch(:sql).include?("id < ") }, "procedure lookup must use a keyset cursor"
    exact_query, procedure_query = [
      queries.find { |query| query.fetch(:sql).include?("md5") },
      queries.find { |query| query.fetch(:sql).include?("id < ") }
    ]
    indexes = NevaehOsAction.connection_pool.with_connection { |connection| connection.indexes(:nevaeh_os_actions).map(&:name) }
    assert_includes indexes, "index_os_actions_on_reasoning_inputs"
    assert_includes indexes, "index_os_actions_on_reasoning_procedure"
    assert_scoped_index(exact_query)
    assert_scoped_index(procedure_query)
  end

  test "stale Studio revisions are reexecuted and older live exact candidates are still found" do
    first = execute(resource_command)
    assert_equal 1, first.dig("outcome", "studio_resource", "revision")
    studio("put", { "id" => @component["id"], "revision" => 1, "kind" => "hairstyle",
      "name" => "Updated", "data" => { "key" => "braids" } })

    current = execute(resource_command)
    source_id = @last_action.id
    assert_equal "validated_procedure", current["mode"]
    assert_equal 2, current.dig("outcome", "studio_resource", "revision")
    17.times do
      NevaehOsAction.create!(user: @actor, command: resource_command, request_key: SecureRandom.uuid,
        status: "completed", result: first)
    end
    exact = execute(resource_command)
    assert_equal "validated_outcome", exact["mode"]
    assert_equal source_id, exact["reused_receipt_id"]
    assert_equal 2, exact.dig("outcome", "studio_resource", "revision")
  end

  private

  def create_site(owner)
    DymondSite::Site.create!(tenant: owner, name: "Reasoning acceptance", host: "reasoning-#{SecureRandom.hex(6)}.example.test")
  end

  def studio(action, payload, actor: @actor, site: @site)
    worker = action == "get" ? "library_lookup" : "library_resources"
    Studio::Workers::Workspace.perform(worker, payload.merge("user_id" => actor.id, "site_id" => site.id, "action" => action))
  end

  def command(slug: "studio-draft", name: "First assembly", component: @component["id"])
    NevaehOs::Reasoning.command(site: @site, payload: {
      "objective" => "Select character resources, assemble them, and prepare a draft CMS page",
      "targets" => %w[studio_resource studio_assembly draft_page],
      "inputs" => { "resource_id" => component, "parts" => { "hair" => component },
        "assembly_name" => name, "page_title" => "Studio character", "page_slug" => slug }
    })
  end

  def resource_command(id = @component.fetch("id"))
    NevaehOs::Reasoning.command(site: @site, payload: {
      "objective" => "Read a current Studio resource",
      "targets" => ["studio_resource"],
      "inputs" => { "resource_id" => id }
    })
  end

  def execute(command, expected: true, reuse_state: "committed")
    action = NevaehOsAction.create!(user: @actor, request_key: SecureRandom.uuid, command: command)
    if ENV["NEVAEH_REASONING_BENCHMARK"] == "1"
      layers = measure_worker(action)
      (@benchmark_layers ||= []) << layers
    else
      NevaehOs::Worker.perform("execute", "action_id" => action.id)
    end
    @last_action = action.reload
    assert_equal expected ? "completed" : "failed", action.status, action.result.inspect
    assert_equal expected, action.result["success"]
    assert_equal expected ? reuse_state : "ineligible", action.result["reuse_state"]
    action.result
  end

  def assert_scoped_index(query)
    NevaehOsAction.transaction(requires_new: true) do
      NevaehOsAction.connection_pool.with_connection do |connection|
        connection.execute("SET LOCAL enable_seqscan = off")
        plan = connection.exec_query("EXPLAIN #{query.fetch(:sql)}", "Reasoning plan", query.fetch(:binds))
        explain = plan.rows.flatten.join("\n")
        assert_match(/Index Scan using index_os_actions_on_reasoning_(?:inputs|procedure)/, explain)
        condition = explain.lines.find { |line| line.include?("Index Cond") }
        %w[user_id site_id targets contract].each { |key| assert_includes condition.to_s, key }
      end
      raise ActiveRecord::Rollback
    end
  end

  def measure_worker(action)
    commits, promotions = [], []
    notifications = lambda do |_, started, finished, _, payload|
      sql = payload[:sql]
      duration = (finished - started) * 1000
      commits << duration if sql == "COMMIT"
      promotions << duration if sql.include?("jsonb_set(result, '{reuse_state}'")
    end
    started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    result = ActiveSupport::Notifications.subscribed(notifications, "sql.active_record", monotonic: true) do
      NevaehOs::Worker.perform("execute", "action_id" => action.id)
    end
    worker_ms = (Process.clock_gettime(Process::CLOCK_MONOTONIC) - started) * 1000
    result.fetch("metrics").merge("db_commit_ms" => commits.empty? ? nil : commits.sum.round(3),
      "eligibility_write_ms" => promotions.empty? ? nil : promotions.sum.round(3), "worker_ms" => worker_ms.round(3))
  end
end
