# frozen_string_literal: true

require "test_helper"

class NevaehReasoningTest < ActiveSupport::TestCase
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
      puts JSON.generate({ initial: initial["metrics"], exact: repeated["metrics"], variant: variant["metrics"] })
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
  end

  test "disabled existing capability blocks replay and rejects arbitrary operations" do
    execute(command)
    capability = NevaehCapability.find_by!(slug: "studio.workspace.library.lookup")
    capability.update!(enabled: false)
    assert_raises(ArgumentError) { NevaehOs::Reasoning.authorize!(@actor, command) }
    assert_raises(ArgumentError) do
      NevaehOs::Reasoning.command(site: @site, payload: { "objective" => "Run arbitrary code", "targets" => ["eval"], "inputs" => {} })
    end
  ensure
    capability&.update!(enabled: true)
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

  def execute(command, expected: true)
    action = NevaehOsAction.create!(user: @actor, request_key: SecureRandom.uuid, command: command)
    NevaehOs::Worker.perform("execute", "action_id" => action.id)
    action.reload
    assert_equal expected ? "completed" : "failed", action.status, action.result.inspect
    assert_equal expected, action.result["success"]
    action.result
  end
end
