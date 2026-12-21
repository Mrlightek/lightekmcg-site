# frozen_string_literal: true

require "digest"

module NevaehOs
  # A short script uses the same project and Performed Short workers as Studio.
  module AnimatedShort
    HEADER = /\A(?:please )?(?:make|create|produce) (?:an? )?animated short (?:called|named) (.+)\z/i
    CAST_LINE = /\ACast ([^:]{1,60}):\s*(.+)\z/i
    CAST_ID = /\A#([1-9][0-9]{0,17})\z/
    DIALOGUE = /\A([^:]{1,60}):\s*(.+)\z/

    def self.command(text)
      header, *lines = text.lines.map(&:strip).reject(&:empty?)
      match = HEADER.match(header.to_s)
      return unless match

      cast_lines, dialogue = lines.partition { |line| line.match?(/\Acast\s/i) }
      cast = cast_lines.each_with_object({}) do |line, assignments|
        entry = CAST_LINE.match(line)
        raise ArgumentError, "Use Cast Character: Saved Cast name or Cast Character: #123." unless entry

        role = entry[1].strip.downcase
        raise ArgumentError, "Assign #{entry[1].strip} to one Cast asset only." if assignments.key?(role)

        assignments[role] = entry[2].strip
      end
      { "kind" => "production", "operation" => "animated_short",
        "values" => normalize("name" => match[1], "dialogue" => dialogue, "cast" => cast) }
    end

    def self.normalize(values)
      unless values.is_a?(Hash) && (values.keys - %w[name dialogue cast]).empty?
        raise ArgumentError, "Give the animated short a title and two to four dialogue lines."
      end

      name = values["name"].to_s.strip
      unless values["name"].is_a?(String) && name.length.between?(1, 120) && !name.match?(/[[:cntrl:]]/)
        raise ArgumentError, "Use an animated short title of 1–120 characters."
      end

      lines = values["dialogue"]
      unless lines.is_a?(Array) && lines.size.between?(2, 4)
        raise ArgumentError, "Put two to four lines beneath the title, each on its own line as Character: dialogue."
      end

      speakers = []
      turns = lines.map do |line|
        cue = DIALOGUE.match(line.strip) if line.is_a?(String)
        speaker = cue&.[](1)&.strip
        speech = cue&.[](2)&.strip
        unless speaker && !speaker.empty? && speech && speech.length.between?(1, 80) &&
            !speaker.match?(/[[:cntrl:]]/) && !speech.match?(/[[:cntrl:]]/)
          raise ArgumentError, "Use Character: dialogue with up to 80 spoken characters per line."
        end

        speakers << speaker unless speakers.any? { |item| item.casecmp?(speaker) }
        "#{speakers.find { |item| item.casecmp?(speaker) }}: #{speech}"
      end
      raise ArgumentError, "Give exactly two named characters at least one speaking line each." unless speakers.size == 2

      cast = values["cast"]
      unless cast.is_a?(Hash) && cast.size == speakers.size && speakers.all? { |role| cast.key?(role.downcase) }
        raise ArgumentError, "Choose saved Cast for #{speakers.join(' and ')}. Add one Cast Character: Asset name or Cast Character: #123 line per role."
      end
      unless cast.values.all? { |value| value.is_a?(String) && value.length.between?(1, 160) && !value.match?(/[[:cntrl:]]/) }
        raise ArgumentError, "Use a saved Cast name or asset ID for each role."
      end

      { "name" => name, "dialogue" => turns, "cast" => cast.sort.to_h }
    end

    def self.bind_cast!(actor:, site:, values:)
      authorize!(actor, site)
      input = normalize(values)
      access = Studio::PwaAccess.new("user_id" => actor.id, "site_id" => site.id)
      library = StudioAsset.for_actor(access).where(site_id: site.id, kind: "blend", status: "ready")
        .where("metadata ->> 'character_profile' IS NOT NULL").includes(native_attachment: :blob)
      cast = input.fetch("cast").to_h do |role, selection|
        if (id = CAST_ID.match(selection))
          asset = library.find_by(id: id[1])
        else
          matches = library.where("LOWER(name) = ?", selection.downcase).limit(2).to_a
          raise ArgumentError, "More than one Cast asset is named #{selection}. Assign #{role} by asset ID." if matches.size > 1

          asset = matches.first
        end
        profile = asset&.metadata&.fetch("character_profile", nil)
        unless profile && asset.native.attached? && profile["source_blob_id"] == asset.native.blob.id && profile.dig("bindings", "jaw_open").present?
          raise ArgumentError, "#{role} needs a ready speaking Cast asset from this Studio site. Check Cast and assign the saved name or ID."
        end

        [ role, { "asset_id" => asset.id, "profile" => profile } ]
      end
      if cast.values.map { |assignment| assignment.fetch("asset_id") }.uniq.size != 2
        raise ArgumentError, "Choose a different saved Cast asset for each character."
      end

      cast
    end

    def self.verify_cast!(actor:, site:, values:, cast:)
      current = bind_cast!(actor: actor, site: site, values: values)
      raise ArgumentError, "A selected Cast asset changed. Check the current Cast and submit the short again." unless current == cast

      current
    end

    def self.authorize!(actor, site)
      Studio::Director::Producer.authorize!(actor, site)
      policy = LightekPwa::Policy.new(user: actor, site: site)
      policy.authorize_capability!("studio.workspace.project.create")
      policy.authorize_capability!(Studio::Performance::CharacterScene::CAPABILITY)
    end

    def self.start!(actor:, site:, values:, cast:, action_id:)
      input = normalize(values)
      name = input.fetch("name")
      script = input.fetch("dialogue")
      parts = script.map { |line| line.split(": ", 2) }
      speakers = parts.map(&:first).uniq
      characters = speakers.map.with_index do |speaker, index|
        { "name" => speaker, "voice" => %w[en-us en-gb].fetch(index),
          "cast_asset_id" => cast.fetch(speaker.downcase).fetch("asset_id") }
      end
      turns = parts.map { |speaker, line| { "speaker" => speakers.index(speaker), "dialogue" => line } }
      key = "nevaeh-animated-short-#{action_id}"
      fingerprint = Digest::SHA256.hexdigest(input.to_json)
      context = { "user_id" => actor.id, "site_id" => site.id }

      operation_id = actor.with_lock do
        result = Studio::Workers::Workspace.perform("project_create", context.merge(
          "request_key" => key, "name" => name, "studio_entry" => "stage", "format" => "landscape"))
        project = StudioProject.where(owner: actor, site: site).find(result.fetch(:project_id))
        production = project.productions.first
        if production
          unless production.metadata["animated_short_fingerprint"] == fingerprint
            raise ArgumentError, "This production request already belongs to a different script."
          end
          next production.metadata.fetch("animated_short_operation_id")
        end

        verify_cast!(actor: actor, site: site, values: input, cast: cast)
        source = project.studio_scenes.find(result.fetch(:scene_id))
        production = project.productions.create!(name: name, kind: "film", status: "preproduction")
        workspace = source.settings.fetch("workspace", {}).deep_dup
        workspace["story"] = workspace.fetch("story", {}).merge("scriptDraft" => script.join("\n"))
        source.update!(production: production, settings: source.settings.merge("workspace" => workspace))
        performance = Studio::Workers::Workspace.perform("character_scene_prepare", context.merge(
          "scene_id" => source.id, "request_key" => key, "mode" => "dialogue", "scene_template" => "studio",
          "shot_name" => name, "characters" => characters, "turns" => turns))
        id = performance.fetch(:operation_id)
        captured = project.studio_operations.find(id).manifest.fetch("inputs").fetch("characters")
        unless captured.zip(speakers).all? { |row, speaker| row["cast_profile"] == cast.fetch(speaker.downcase).fetch("profile") }
          raise ArgumentError, "A Cast source changed while the preview was being prepared. Submit the short again."
        end
        production.update!(metadata: production.metadata.merge(
          "animated_short_fingerprint" => fingerprint, "animated_short_operation_id" => id))
        id
      end
      receipt(actor: actor, site: site, operation_id: operation_id)
    end

    def self.receipt(actor:, site:, operation_id:)
      authorize!(actor, site)
      access = Studio::PwaAccess.new("user_id" => actor.id, "site_id" => site.id)
      operation = Studio::Performance::CharacterScene.find(access, operation_id)
      raise ActiveRecord::RecordNotFound unless operation.studio_project.site_id == site.id

      production = operation.production
      unless production && production.metadata["animated_short_operation_id"] == operation.id
        raise ActiveRecord::RecordNotFound
      end

      value = Studio::Performance::CharacterScene.receipt(access: access, id: operation.id)
      scene_id = value[:scene_id] || operation.studio_scene_id
      preview = value[:url].presence if value[:status] == "completed"
      status = value.fetch(:status)
      status = "failed" if status == "completed" && !preview
      error = value[:error].presence
      error ||= "The render completed without a playable preview." if status == "failed" && value[:status] == "completed"
      text = case status
      when "completed" then "The animated preview for #{production.name} is ready."
      when "failed" then "I couldn’t finish #{production.name}. #{error}".strip
      when "cancelled" then "The animated preview for #{production.name} was cancelled."
      else "I’ve started #{production.name}. Studio is preparing the performance and preview."
      end
      { "animated_short_operation_id" => operation.id, "production_id" => production.id, "scene_id" => scene_id,
        "name" => production.name, "status" => status, "phase" => value[:phase], "text" => text, "error" => error,
        "preview_url" => preview, "studio_url" => "/dashboard/studio-broadcasting/workspace/#{scene_id}?site_id=#{site.id}&workspace=3d",
        "links" => [ { "label" => "Open production in Studio", "url" => "/dashboard/studio-broadcasting/workspace/#{scene_id}?site_id=#{site.id}&workspace=3d" } ] }.compact
    end
  end
end
