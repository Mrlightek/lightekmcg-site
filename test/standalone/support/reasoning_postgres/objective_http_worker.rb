# frozen_string_literal: true

abort "Use an isolated browser acceptance schema" unless ENV["NEVAEH_OBJECTIVES_SCHEMA"]
require_relative "test_helper"

value = Integer(ARGV.fetch(1), 10)
case ARGV.fetch(0)
when "action"
  result = ObjectiveWorkerBenchmark.deliver(NevaehOsAction.find(value))
when "step"
  goal = NevaehGoal.find(value)
  NevaehOs::GoalTickJob.perform_now(goal.id)
  step = goal.steps.find_by(status: "running")
  if step
    run = step.nevaeh_agent_run
    NevaehOs::AgentRunJob.perform_now(run.id)
    result = ObjectiveWorkerBenchmark.deliver(run.reload.nevaeh_os_action)
    NevaehOs::GoalTickJob.perform_now(goal.id)
  else
    result = { status: goal.reload.status }
  end
when "publish"
  DymondSite::Site.find(value).pages.find_by!(slug: ARGV.fetch(2)).update!(published: true)
  result = { published: true }
when "edit_draft"
  site = DymondSite::Site.find(value)
  page = site.pages.find(Integer(ARGV.fetch(2), 10))
  abort "Expected a private draft" if page.published?
  section = page.sections.order(:position).first!
  before = section.data.fetch("heading")
  source = LightekGrowth::WebsiteChange.where(site_id: site.id, operation: "compose").find_by!("result ->> 'page_id' = ?", page.id.to_s)
  receipt = NevaehOsAction.find(source.action_id).result
  release = receipt.fetch("outcome").fetch("cms_designed_draft").fetch("source").fetch("release")
  section.update!(data: section.data.merge("heading" => "Edited heading"))
  retained = DymondSite::SiteTemplate.find_by!(key: release).settings.fetch("lightek_studio_release")
  result = { before: before, after: section.reload.data.fetch("heading"),
    source: retained.fetch("sections").first.fetch("data").fetch("heading"), published: page.reload.published? }
when "revoke"
  site = DymondSite::Site.find(value)
  NevaehOs::WebsiteMarketing.configure!(actor: site.tenant, site_id: site.id, enabled: false)
  result = { revoked: true }
else
  abort "Unknown browser acceptance fixture operation"
end
puts JSON.generate(result)
STDOUT.flush
exit! 0
