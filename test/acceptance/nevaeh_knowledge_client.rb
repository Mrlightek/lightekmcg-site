# frozen_string_literal: true

abort "Isolated acceptance only" unless Rails.env.test? && ENV["NEVAEH_LIVE_KNOWLEDGE"] == "1"

actor_id, client_key = ARGV
actor = User.find(actor_id)
checkpoint = NevaehKnowledge::ClientSession.sync!(actor: actor, client_key: client_key, page: JSON.parse($stdin.read))
puts JSON.generate(pid: Process.pid, checkpoint: checkpoint)
