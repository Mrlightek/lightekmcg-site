# frozen_string_literal: true

abort "Use an isolated goal acceptance schema" unless ENV["NEVAEH_OBJECTIVES_SCHEMA"]
require_relative "test_helper"

first, second = ARGV.map { |id| NevaehGoal.find(Integer(id, 10)) }
raise "Resume fixtures must belong to the same actor" unless first.user_id == second.user_id

metrics = []
[first, second].each do |goal|
  NevaehOs::Goals.control!(goal: goal, actor: goal.user, operation: goal.status == "paused" ? "resume" : "start")
  goal.steps.where.not(status: "completed").count.times do
    NevaehOs::GoalTickJob.perform_now(goal.id)
    step = goal.steps.find_by!(status: "running")
    run = step.nevaeh_agent_run
    NevaehOs::AgentRunJob.perform_now(run.id)
    action = run.reload.nevaeh_os_action
    metrics << ObjectiveWorkerBenchmark.deliver(action)
    NevaehOs::GoalTickJob.perform_now(goal.id)
    step.reload
    raise "Goal #{goal.id} step #{step.key} is #{step.status}: #{step.error}; action #{action.reload.status}; result #{action.result.slice('success', 'reuse_state', 'mode', 'error')}" unless step.status == "completed"
  end
end

puts JSON.generate(goals: [first.id, second.id], pid: Process.pid, metrics: metrics)
$stdout.flush
exit! 0
