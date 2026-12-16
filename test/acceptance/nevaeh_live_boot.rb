# frozen_string_literal: true

abort "Use an isolated Rails test database and loopback Redis" unless ENV["RAILS_ENV"] == "test" &&
  ENV["DB_HOST"] == "127.0.0.1" && ENV["REDIS_URL"] == "redis://127.0.0.1:6379/13"

require_relative "../../config/environment"
ActiveJob::Base.queue_adapter = :sidekiq

class NevaehLiveQueueMetrics
  def call(_worker, job, queue)
    started = Time.now.to_f
    enqueued = job.fetch("enqueued_at").to_f
    enqueued /= 1000 if enqueued > 100_000_000_000
    db_ms = 0
    if %w[NevaehKnowledgeContributionJob DymondBank::BroadcastAdvertising::ParticipationSettlementJob].include?(job["wrapped"])
      measure = ->(_name, start, finish, _id, _payload) { db_ms += (finish - start) * 1000 }
      result = ActiveSupport::Notifications.subscribed(measure, "sql.active_record", monotonic: true) { yield }
    else
      result = yield
    end
    if started && enqueued && ENV["NEVAEH_LIVE_QUEUE_METRICS"]
      File.open(ENV.fetch("NEVAEH_LIVE_QUEUE_METRICS"), "a") do |file|
        file.puts JSON.generate(pid: Process.pid, queue: queue, job: job["wrapped"] || job["class"],
          wait_ms: ((started - enqueued) * 1000).round(2), db_ms: db_ms.round(2), run_ms: ((Time.now.to_f - started) * 1000).round(2))
      end
    end
    result
  end
end

# The test advances the existing goal sweep explicitly on its isolated queue.
Sidekiq.configure_server do |config|
  config[:cron_poll_interval] = 600
  config.server_middleware { |chain| chain.add(NevaehLiveQueueMetrics) }
end
