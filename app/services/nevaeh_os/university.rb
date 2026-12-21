# frozen_string_literal: true

module NevaehOs
  module University
    COMMAND = %r{\A/university (labs|status|engine)(?: ([0-9]{1,18}))?\z}i

    module_function

    def reply(actor:, text:)
      match = COMMAND.match(text.to_s.strip)
      return unless match

      action, id = match.captures
      if action.casecmp?("labs")
        return { "status" => "ready", "text" => "Open the University catalog to pick a lab.",
                 "university_url" => "/dashboard/university" }
      end
      type = action.casecmp?("engine") ? "engine" : "human"
      scope = NevaehIntelligences::UniversityFeedback.history(actor: actor, learner_type: type)
      record = id ? scope.find_by(id: id) : scope.order(id: :desc).first
      return { "status" => "ready", "text" => "I couldn't find a University assessment for your account." } unless record

      receipt = record.receipt
      text = "#{record.lab_id} is queued."
      if record.feedback
        score = record.feedback.fetch("score").fetch("total")
        summary = "#{record.lab_id} scored #{score}/100."
        branches = record.feedback.fetch("branches")
        tasks = branches.values_at("should", "could").flatten.map do |branch|
          "#{branch.fetch('branch')} · #{branch.fetch('instructions')}"
        end
        text = ([ summary ] + tasks).join("\n")
      end
      { "status" => "ready", "text" => text, "university_assessment" => receipt }
    end
  end
end
