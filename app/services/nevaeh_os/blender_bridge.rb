# frozen_string_literal: true

require "digest"
require "pathname"
require "json"
require "tempfile"

module NevaehOs
  module BlenderBridge
    KIND = "local_blender_operator"
    TOKEN = /\A[0-9a-f]{32}\z/
    REQUEST_TTL = 300
    SESSION_TTL = 20
    MAX_MESSAGE = 8192

    module_function

    def catalog(version = nil)
      catalogs = (@catalogs ||= %w[operators.json operators-3.4.8.json operators-3.4.7.json operators-3.4.6.json operators-3.4.5.json operators-3.4.4.json operators-3.4.3.json operators-3.3.2.json operators-3.3.0.json].map do |file|
        JSON.parse(Rails.root.join("blender/lightek_nevaeh_bridge", file).read)
      end)
      version ? catalogs.find { |entry| entry.fetch("version") == version } : catalogs.first
    end

    def available_to?(actor)
      Rails.env.development? && actor.role == "super_admin"
    end

    def authorize!(actor)
      raise ArgumentError, "The Blender bridge is available to the local development administrator." unless available_to?(actor)
    end

    def toolbox(actor)
      available = available_to?(actor)
      session = current_session if available
      supported = catalog(session&.fetch("version"))
      { version: supported.fetch("version"), available: available, connected: !session.nil?,
        operators: supported.fetch("operators").map { |key, item|
          { key: key, label: item.fetch("label"), category: item.fetch("category"), opens_dialog: item.fetch("modal") }
        } }
    end

    def catalog_reply(actor, filter)
      authorize!(actor)
      operators = catalog(current_session&.fetch("version")).fetch("operators")
      if filter.empty?
        categories = operators.values.group_by { |entry| entry.fetch("category") }
        rows = categories.map { |category, entries| "#{entries.size} tools · /blender tools #{category}" }
        return { "text" => ([ "#{operators.size} Blender tools. Browse by category." ] + rows).join("\n"), "status" => "ready" }
      end

      term = filter.tr("_", " ").downcase
      rows = operators.select do |key, entry|
        [ key, entry.fetch("label"), entry.fetch("category") ].any? { |field| field.tr("_", " ").downcase.include?(term) }
      end
      text = rows.first(25).map do |key, entry|
        hint = entry.fetch("modal") ? " · Blender dialog or modal tool" : ""
        "#{entry.fetch('label')} · /blender run #{key}#{hint}"
      end
      text.unshift("#{rows.size} Blender tools matching #{filter}.")
      text << "Narrow the list with /blender tools followed by a tool name or category." if rows.size > 25
      { "text" => text.join("\n"), "status" => "ready" }
    end

    def prepare!(actor, command)
      authorize!(actor)
      input = command.fetch("operator").strip
      session = current_session
      raise ArgumentError, "Open Blender’s Nevaeh Bridge panel and connect this window first." unless session

      rows = catalog(session.fetch("version")).fetch("operators")
      key = input.downcase.delete_prefix("lightek.")
      unless rows.key?(key)
        key = rows.find { |_id, entry| entry.fetch("label").casecmp?(input) }&.first
      end
      raise ArgumentError, "Blender tool not found. Try /blender tools followed by a tool name." unless key
      options = validate_options!(command.fetch("options"))

      { "kind" => KIND, "operator" => key, "options" => options, "session" => session.fetch("id") }
    end

    def enqueue!(action)
      authorize!(action.user)
      command = action.command
      id = Digest::SHA256.hexdigest([ Rails.root, action.user.id, action.id, action.request_key ].join("\0"))[0, 32]
      directory = private_dir(root.join(id))
      unless read_json(directory.join("request.json"))
        session = current_session
        if !session || session.fetch("id") != command.fetch("session")
          raise ArgumentError, "The Blender connection changed. Connect your window and send a new request."
        end
        operator = command.fetch("operator")
        catalog(session.fetch("version")).fetch("operators").fetch(operator)
        options = validate_options!(command.fetch("options"))
        request = { "id" => id, "session" => command.fetch("session"), "operator" => operator,
          "options" => options, "queued_at" => Time.now.to_f, "expires_at" => Time.now.to_i + REQUEST_TTL }
        publish(directory.join("request.json"), request)
      end
      { "bridge_id" => id }
    end

    def status(action)
      authorize!(action.user)
      id = action.result["bridge_id"]
      return outcome("failed", "The Blender request could not be found.") unless id.is_a?(String) && TOKEN.match?(id)

      directory = root.join(id)
      return outcome("failed", "The Blender request could not be found.") unless directory.directory? && !directory.symlink?

      request = read_json(directory.join("request.json"))
      return outcome("failed", "The Blender request could not be found.") unless request&.fetch("id", nil) == id

      return outcome("failed", "The Blender request is invalid.") unless request["expires_at"].is_a?(Integer)

      result = read_json(directory.join("result.json"))
      if result && result["id"] == id && %w[completed opened failed cancelled].include?(result["status"])
        return outcome(result.fetch("status"), result.fetch("text").to_s[0, 500])
      end
      if File.file?(directory.join("started"))
        return outcome("running", "Blender is running the tool.") if Time.now.to_i <= request.fetch("expires_at") + 1800

        return outcome("failed", "Blender did not report a result. Check the project before retrying.")
      end
      if Time.now.to_i > request.fetch("expires_at") || read_json(root.join("session.json"))&.fetch("id", nil) != request.fetch("session")
        return outcome("failed", "This Blender request expired or disconnected. Connect your Blender window and send it again.")
      end

      outcome("dispatched", "Ready in Blender. Open the Nevaeh Bridge panel to run it.")
    end

    def outcome(status, text)
      { status: status, error: status == "failed" ? text : nil, result: { "text" => text } }
    end

    def validate_options!(options)
      valid = options.is_a?(Hash) && options.size <= 16 && options.all? do |key, value|
        key.is_a?(String) && key.match?(/\A[a-z][a-z0-9_]{0,50}\z/) && case value
                                                                       when String then value.valid_encoding? && value.bytesize <= 256 && !value.include?("\0")
                                                                       when Integer, Float then value.finite? && value.abs <= 1_000_000
                                                                       when TrueClass, FalseClass then true
                                                                       else false
                                                                       end
      end
      raise ArgumentError, "Use a small JSON object of Blender operator properties." unless valid

      options
    end

    def root
      private_dir(Pathname.new(Dir.home).join(".lightek-nevaeh-blender"))
    end

    def private_dir(path)
      begin
        Dir.mkdir(path, 0o700)
      rescue Errno::EEXIST
        # Both processes can initialize the bridge at the same time.
      end
      stat = path.lstat
      unless stat.directory? && stat.uid == Process.uid && (stat.mode & 0o077).zero?
        raise ArgumentError, "The Blender bridge directory must be owned by you and private."
      end
      path
    end

    def current_session
      session = read_json(root.join("session.json"))
      return unless session && session["id"].is_a?(String) && TOKEN.match?(session["id"])
      return unless session["version"].is_a?(Array) && catalog(session["version"])
      return unless session["heartbeat"].is_a?(Integer) && (Time.now.to_i - session["heartbeat"]).between?(0, SESSION_TTL)

      session
    end

    def read_json(path)
      data = File.open(path, File::RDONLY | File::NOFOLLOW | File::NONBLOCK) do |file|
        stat = file.stat
        return unless stat.file? && stat.uid == Process.uid && (stat.mode & 0o077).zero?

        file.read(MAX_MESSAGE + 1)
      end
      return unless data && data.bytesize <= MAX_MESSAGE
      value = JSON.parse(data)
      value if value.is_a?(Hash)
    rescue Errno::ENOENT, Errno::ELOOP, JSON::ParserError
      nil
    end

    def publish(target, value)
      Tempfile.create([ "request", ".tmp" ], target.dirname.to_s) do |file|
        file.write(JSON.generate(value))
        file.flush
        file.fsync
        File.link(file.path, target)
      end
    rescue Errno::EEXIST
      # A retry retains the original request and its original expiry.
    end
  end
end
