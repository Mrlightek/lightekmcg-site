# frozen_string_literal: true

require "date"

module NevaehOs
  class StudioDelivery
    SCENE_PATH = %r{\A/dashboard/studio-broadcasting/workspace/([1-9][0-9]{0,17})/?\z}
    SAVE = /\Aremember (?:that )?the cut (?:goes out|is due) (?:on )?(?<date>\d{4}-\d{2}-\d{2}|#{Date::DAYNAMES.join("|")})\s*(?:,?\s+and|[.!])\s+the (?<team>[[:alnum:]][[:alnum:] '&’\-]{0,74} team) is (?:already )?working (?:from|off) the approved plan[.!]?\z/i
    INTRO_QUESTION = /\A(?:can|could|should) (?:we|I) (?:swap|change|replace) the intro\??\z/i
    CLEARANCE = /\A(?:the )?(?<team>[[:alnum:]][[:alnum:] '&’\-]{0,74} team) (?:cleared|approved|confirmed) the intro (?:change|swap)[.!]?\z/i
    PREVIEW = /\A(?:please )?render (?:a|the) (?:(?<seconds>1[0-2]|[1-9])[- ]second )?rehearsal preview(?: (?:for|of) this scene)?[.!]?\z/i
    STATUS = /\A(?:please )?(?:check|show) rehearsal #?(?<id>[1-9][0-9]{0,17})[.!]?\z/i
    APPLY = /\A(?:please )?apply rehearsal #?(?<id>[1-9][0-9]{0,17})[.!]?\z/i

    def self.reply(actor:, text:, page_context:, request_key:)
      return unless text.is_a?(String) && text.length <= 4_000

      query = text.strip
      operation, pattern = {
        remember: SAVE, advise: INTRO_QUESTION, clear_intro: CLEARANCE, preview: PREVIEW, status: STATUS, apply: APPLY
      }.find { |_name, candidate| candidate.match?(query) }
      return unless operation

      location = SCENE_PATH.match(page_context&.fetch("path", "").to_s)
      # Standalone phrasing about a scene can still be handled by the existing
      # assistant Stage when the user is outside an actual Studio scene.
      return unless location

      session = new(actor: actor, scene_id: location[1], site_id: page_context["site_id"])
      session.perform(operation, pattern.match(query), request_key: request_key)
    end

    def initialize(actor:, scene_id:, site_id:)
      @actor = actor
      @scene = StudioScene.joins(:studio_project).where(studio_projects: { owner_id: actor.id }).find(scene_id)
      raise ActiveRecord::RecordNotFound unless @scene.production_id

      @production = Studio::Director::Rehearsal.production!(@scene.production_id, actor: actor)
      unless @production.studio_project_id == @scene.studio_project_id &&
          (!site_id || @scene.studio_project.site_id.to_s == site_id.to_s)
        raise ActiveRecord::RecordNotFound
      end
    end

    def perform(operation, inputs, request_key:)
      case operation
      when :remember then remember(inputs[:date], inputs[:team])
      when :advise then advise
      when :clear_intro then clear_intro(inputs[:team])
      when :preview
        values = { "scene_id" => @scene.id }
        values["preview_seconds"] = Integer(inputs[:seconds]) if inputs[:seconds]
        dispatch("rehearse", @production.id, request_key: request_key, values: values)
      when :apply, :status
        rehearsal = Studio::Director::Rehearsal.find!(inputs[:id], actor: @actor)
        raise ActiveRecord::RecordNotFound unless rehearsal.studio_scene_id == @scene.id

        dispatch("rehearsal_#{operation}", rehearsal.id, request_key: request_key)
      end
    end

    private

    def records
      NevaehStudioDelivery.where(user: @actor, studio_scene: @scene)
    end

    def remember(date, team)
      day = delivery_date(date)
      record = NevaehStudioDelivery.create_or_find_by!(user: @actor, studio_scene: @scene) do |item|
        item.assign_attributes(delivery_on: day, team: team)
      end
      record.with_lock do
        if record.delivery_on != day || !record.team.casecmp?(team)
          record.update!(delivery_on: day, team: team, intro_change_cleared_at: nil)
        end
      end
      answer("I’ve saved the #{display_date(record)} delivery for this scene. The #{record.team} is working from the approved plan.", record)
    end

    def advise
      record = records.first
      return answer("I don’t have a delivery commitment for this scene yet. You can tell me the cut’s due date and who is working from the approved plan.") unless record

      if record.intro_change_cleared_at
        answer("You recorded that the #{record.team} cleared the intro change. The cut is still due #{display_date(record)}. Check the revised intro in the timeline before you commit it.", record)
      else
        answer("The cut is due #{display_date(record)}, and the #{record.team} is working from the approved plan. Check with them before swapping the intro. Ask if they can accommodate it and still make delivery.", record)
      end
    end

    def clear_intro(team)
      record = records.first
      return answer("I need the saved delivery commitment for this scene before I can record the team’s decision.") unless record

      record.with_lock do
        unless record.team.casecmp?(team)
          return answer("I have the #{record.team} on this commitment. Confirm their decision before I update it.", record)
        end

        record.update!(intro_change_cleared_at: Time.current) unless record.intro_change_cleared_at
      end
      answer("I’ve recorded your update that the #{record.team} cleared the intro change. The delivery is still #{display_date(record)}.", record)
    end

    def delivery_date(value)
      if (weekday = Date::DAYNAMES.index { |day| day.casecmp?(value) })
        today = Date.current
        today + ((weekday - today.wday) % 7)
      else
        Date.iso8601(value)
      end
    rescue Date::Error
      raise ArgumentError, "Use a valid delivery date in YYYY-MM-DD format."
    end

    def display_date(record)
      record.delivery_on.strftime("%A, %B %-d, %Y")
    end

    def answer(text, record = nil)
      result = { "text" => text, "status" => "studio_delivery", "sources" => [] }
      if record
        result["studio_delivery"] = { "scene_id" => @scene.id, "delivery_on" => record.delivery_on.iso8601,
          "team" => record.team, "intro_change_cleared" => record.intro_change_cleared_at.present? }
      end
      result
    end

    def dispatch(operation, id, request_key:, values: nil)
      agent = Agents.resolve!("nevaeh", @actor)
      command = { "kind" => "production", "operation" => operation, "id" => id, "agent_id" => agent.id }
      command["values"] = values if values
      action = Dispatch.submit!(actor: @actor, command: command, request_key: request_key)
      label = operation == "rehearse" ? "Rehearsal preview" : "Rehearsal ##{id}"
      { "text" => "#{label} · #{action.status}. Follow the Studio receipt here.", "status" => action.status,
        "action_id" => action.id, "sources" => [] }
    end
  end
end
