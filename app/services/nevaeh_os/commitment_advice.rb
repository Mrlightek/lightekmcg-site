# frozen_string_literal: true

module NevaehOs
  # Nevaeh's identity and applied model: agreements, practical timing and group impact.
  # Her faith and conduct guide adds verification, consultation and keeping trust.
  module CommitmentAdvice
    ADVICE_QUESTION = /\b(?:what (?:should (?:I|we) do|would you do|do you suggest)|how (?:should (?:I|we)|would you) handle (?:it|this))\?\z/i
    CHANGE = /\b(?:last[- ]minute change|change (?:\d+|one|two|three) hours? before launch|(?:change|move|switch) (?:the |our |my )?(?:plans?|schedule|launch|delivery|deadline))\b/i
    RELIANCE = /\b(?:counting on|relying on|already (?:working from|acting on|working to|started working from|made plans around))\b/i
    WORK_CONTEXT = /\b(?:launch|release|deadline|delivery|studio|team|collaborator)\b/i
    CLEARANCE = /\A(?:update:\s*)?the (?:other |affected )?(?<party>team|person) confirmed (?:they|we) can (?:make|accommodate) the change without (?:missing the deadline|breaking (?:the|our) (?:agreement|promise|commitment))[.!]?\z/i

    WORK_ADVICE = "I’d keep the agreed plan in place for now. Find out what makes the change urgent, then ask the team already working from the plan what it would cost them to switch. If the change holds up and they can make it work, agree on what changes and who needs the update.".freeze
    PERSONAL_ADVICE = "I’d keep the plan for now. Ask what changed, then talk to the person who’s counting on the original plan before you promise anything new. If you can work it out together, tell everyone affected what you’ve agreed to.".freeze
    WORK_REVISED = "With the team confirming they can accommodate it, I’d revisit the change. If it still solves the problem, agree on exactly what changes and tell everyone working from the original plan. Keep the deadline and any other commitments you haven’t agreed to change.".freeze
    PERSONAL_REVISED = "If the person who was counting on you says they can accommodate it, I’d consider changing the plan. Confirm the new arrangement with everyone affected and keep the parts of the original promise that still apply.".freeze

    def self.reply(text, history:)
      return unless text.is_a?(String) && text.length <= 4_000

      query = text.strip
      advice = initial_advice(query) || revised_advice(query, history)
      return unless advice

      {"text" => advice, "provider" => "rules", "status" => "commitment_advice", "sources" => []}
    end

    def self.initial_advice(query)
      return if query.start_with?("/") || !ADVICE_QUESTION.match?(query) || !CHANGE.match?(query) || !RELIANCE.match?(query)

      WORK_CONTEXT.match?(query) ? WORK_ADVICE : PERSONAL_ADVICE
    end

    def self.revised_advice(query, history)
      clearance = CLEARANCE.match(query)
      return unless clearance && history.is_a?(Array)

      prior = history.last
      return unless prior.is_a?(Array) && prior.length == 2 && prior.first.is_a?(String) && prior.first.length <= 4_000

      # Browser history carries a conversation only. It never verifies an agreement
      # or authorizes a change in Lightek.
      initial = initial_advice(prior.first.strip)
      return unless initial && initial == prior.last

      if initial == WORK_ADVICE && clearance[:party].casecmp?("team")
        WORK_REVISED
      elsif initial == PERSONAL_ADVICE && clearance[:party].casecmp?("person")
        PERSONAL_REVISED
      end
    end
    private_class_method :initial_advice, :revised_advice
  end
end
