# frozen_string_literal: true

require "tmpdir"
require_relative "nevaeh_live_boot"
require_relative "../support/ad_participation_fixture"
require "sidekiq/api"

class AdParticipationLive
  include AdParticipationFixture

  JOB = DymondBank::BroadcastAdvertising::ParticipationSettlementJob

  def run
    Dir.mktmpdir("lfi-test") do |dir|
      ENV["NEVAEH_LIVE_QUEUE_METRICS"] = File.join(dir, "queue.jsonl")
      @worker_log = File.join(dir, "worker.log")
      fixture = participation_fixture
      pool, funding_ms = time { fund_participation(fixture) }
      first, reserve_ms = time { reserve_participation(fixture, pool, 80) }
      old_worker = start_worker
      _, accept_ms = time { REWARDS.accept!(actor: fixture.fetch(:customer), request_key: first.request_key) }
      wait_until("first settlement") { first.reload.settled_at? }
      stop_worker

      # Independent connections contend for the final 60 cents.
      barrier = Queue.new
      concurrent, contention_ms = time do
        Array.new(2) do
          Thread.new do
            ActiveRecord::Base.connection_pool.with_connection do
              values = fixture.transform_values { |record| record.class.find(record.id) }
              barrier.pop
              reserve_participation(values, pool.class.find(pool.id), 60)
            end
          rescue REWARDS::Unavailable
            nil
          end
        end.tap { 2.times { barrier << true } }.map(&:value)
      end
      check(concurrent.compact.one?, "exactly one concurrent request reserved the remaining balance")
      recovery = concurrent.compact.first
      REWARDS.accept!(actor: fixture.fetch(:customer), request_key: recovery.request_key)
      queue = Sidekiq::Queue.new("default")
      queued = queue.find do |entry|
        entry.display_class == JOB.name && entry.args.first.fetch("arguments") == [ recovery.id ]
      end
      check(queued, "a committed acceptance enqueued the reward with the worker down")
      queued.delete
      JOB.perform_later
      new_worker = start_worker
      wait_until("PostgreSQL recovery") { recovery.reload.settled_at? }
      _, replay_ms = time { REWARDS.settle!(recovery) }
      key = "ad-participation-#{recovery.request_key}"
      check(DymondBank::Transaction.where(idempotency_key: key, status: "succeeded").count == 1, "one bank receipt confirmed recovery")
      check(fixture.fetch(:source).ledger_entries.where(reference: key, direction: "debit").count == 1, "exactly one debit")
      check(fixture.fetch(:destination).ledger_entries.where(reference: key, direction: "credit").count == 1, "exactly one credit")
      check(fixture.fetch(:destination).reload.available_cents == 140, "cumulative customer balance matched the funded ceiling")
      wait_until("queue measurements") do
        rows = metrics
        rows.any? { |row| row["pid"] == new_worker && row["job"] == JOB.name && row["db_ms"].positive? }
      end
      payload = { "current_progress" => "20", "target_objective" => "30", "avg_reward_per_unit" => "0.50",
        "max_units_per_period" => 4, "periods_remaining" => 3 }
      _, calculator_ms = time { 500.times { NevaehOs::ParticipationGoal.call(payload) } }
      puts JSON.generate(old_worker: old_worker, new_worker: new_worker, funding_ms: funding_ms, reserve_ms: reserve_ms,
        accept_and_enqueue_ms: accept_ms, two_thread_reserve_ms: contention_ms, settled_replay_ms: replay_ms,
        calculator_500_calls_ms: calculator_ms, jobs: metrics.select { |row| row["job"] == JOB.name },
        balance_cents: fixture.fetch(:destination).available_cents)
    rescue StandardError => error
      warn File.readlines(@worker_log).last(40).join if File.file?(@worker_log)
      raise error
    ensure
      stop_worker
    end
  end

  def metrics
    return [] unless File.file?(ENV.fetch("NEVAEH_LIVE_QUEUE_METRICS"))

    File.readlines(ENV.fetch("NEVAEH_LIVE_QUEUE_METRICS")).map { |line| JSON.parse(line) }
  end

  def start_worker
    @worker = Process.spawn("bundle", "exec", "sidekiq", "-r", "./test/acceptance/nevaeh_live_boot.rb",
      "-q", "default", "-c", "1", out: [ @worker_log, "a" ], err: [ :child, :out ])
  end

  def stop_worker
    return unless @worker

    Process.kill("TERM", @worker)
    wait_until("worker shutdown") { Process.waitpid(@worker, Process::WNOHANG) }
  rescue Errno::ESRCH, Errno::ECHILD
    nil
  ensure
    @worker = nil
  end

  def time
    start = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    result = yield
    [ result, ((Process.clock_gettime(Process::CLOCK_MONOTONIC) - start) * 1000).round(3) ]
  end

  def wait_until(label)
    deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + 45
    loop do
      return if yield
      raise "Timed out waiting for #{label}" if Process.clock_gettime(Process::CLOCK_MONOTONIC) >= deadline

      sleep 0.1
    end
  end

  def check(condition, label)
    raise "Failed: #{label}" unless condition
  end
end

AdParticipationLive.new.run
