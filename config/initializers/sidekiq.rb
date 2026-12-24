# config/initializers/sidekiq.rb
Sidekiq.configure_server do |config|
  config.redis = { url: ENV.fetch("REDIS_URL", "redis://localhost:6379/0") }
  staging_runner = ENV["LIGHTEK_RELEASE_ASSURANCE_RUNNER"] == "1"
  # Interactive replies must not wait behind renders, training or other jobs.
  # One speech slot per ordinary worker process bounds neural CPU/memory use.
  if staging_runner
    config.queues = %w[release_assurance]
  elsif ENV["STUDIO_CLOUD_INGEST_WORKER"] == "1"
    config.queues = %w[studio_ingest]
    config.concurrency = 1
  elsif ENV["STUDIO_CPU_WORKER"] != "1"
    if ENV["LIGHTEK_INSTALL_STUDIO"] != "0"
      # Reserve a slot for Studio even when the default queue is backed up.
      config.capsule("studio") do |capsule|
        capsule.concurrency = 1
        capsule.queues = %w[studio]
      end
      config.capsule("playout") do |capsule|
        capsule.concurrency = 2
        capsule.queues = %w[playout]
      end
      config.capsule("playout_prepare") do |capsule|
        capsule.concurrency = 1
        capsule.queues = %w[playout_prepare]
      end
    end
    config.capsule("nevaeh_voice") do |capsule|
      capsule.concurrency=1
      capsule.queues=%w[nevaeh_voice]
    end
  end
  config.on(:startup) do
    next if ENV["STUDIO_CLOUD_INGEST_WORKER"] == "1"
    schedule_file = Rails.root.join("config/schedule.yml")
    if File.exist?(schedule_file)
      schedules = YAML.load_file(schedule_file)
      schedules = staging_runner ? schedules.slice("release_assurance") : schedules.except("release_assurance")
      if ENV["LIGHTEK_INSTALL_STUDIO"] == "0"
        studio_jobs = schedules.keys.grep(/\Astudio_/)
        studio_jobs.each { |name| Sidekiq::Cron::Job.destroy(name) }
        schedules = schedules.except(*studio_jobs)
      end
      Sidekiq::Cron::Job.load_from_hash schedules
    end
  end
end

Sidekiq.configure_client do |config|
  config.redis = { url: ENV.fetch("REDIS_URL", "redis://localhost:6379/0") }
end
