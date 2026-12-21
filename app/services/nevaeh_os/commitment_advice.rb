# frozen_string_literal: true

module NevaehOs
  # Nevaeh's identity and applied model: agreements, practical timing and group impact.
  # Her faith and conduct guide adds verification, consultation and keeping trust.
  module CommitmentAdvice
    ADVICE_QUESTION = /\b(?:what (?:should (?:I|we) do|would you (?:do|recommend)|do you suggest|do you think (?:I|we) should do)|how (?:should|would) (?:I|we|you) handle (?:it|this|that))\??\z/i
    CHANGE = /\b(?:last[- ]minute change|change (?:\d+|one|two|three) hours? before launch|(?:change|move|switch|scrap|revise|rework|push back) (?:the |our |my |an? )?(?:original |agreed )?(?:plans?|schedule|launch|delivery|deadline|release)|switch (?:things|it) up)\b/i
    RELIANCE = /\b(?:counting on|relying on|depending on|already (?:working from|acting on|working to|working (?:off|on)|started working from|made plans around|set up for))\b/i
    NO_RELIANCE = /\b(?:no(?:body| one| other team) (?:is |was )?|(?:is|are|was|were) not |(?:is|are|was|were)n[’']t )(?:counting on|relying on|depending on)\b/i
    WORK_CONTEXT = /\b(?:launch|release|deadline|delivery|studio|team|collaborator)\b/i

    # An update has to report a concrete outcome. A guess, question, or trailing
    # qualification goes through the normal conversation route.
    UPDATE = /\A(?:update:\s*)?(?:the (?:other |affected )?(?<party>team|person) (?:confirmed(?: that)?|said(?: that)?|says(?: that)?) |they (?:confirmed(?: that)?|said(?: that)?|say(?: that)?) )(?<outcome>[^.!?]+)[.!]?\z/i
    CAN_CHANGE = /\A(?:they|we) can (?:make|accommodate|handle) (?:the change|it|the switch) without (?:missing the deadline|pushing (?:back )?the (?:launch|release)(?: back)?|breaking (?:the|our) (?:agreement|promise|commitment))\z/i
    STAYS_ON_TRACK = /\A(?:they|we) can (?:make|accommodate|handle) (?:the change|it|the switch) and still (?:hit|meet|make) the (?:deadline|launch date)\z/i
    AT_RISK = /\A(?:(?:they|we) (?:can(?:not|[’']t)|could(?: not|n[’']t)) (?:make|accommodate|handle) (?:the change|it|the switch) without (?:missing the deadline|pushing (?:back )?the (?:launch|release)(?: back)?|breaking (?:the|our) (?:agreement|promise|commitment))|(?:switching|making the change|the change) would (?:push (?:back )?the (?:launch|release)(?: back)?|make (?:them|us) miss the deadline|break (?:the|our) (?:agreement|promise|commitment)))\z/i

    WORK_ADVICE = "I’d keep the agreed plan in place for now. Find out what makes the change urgent, then ask the team already working from the plan what it would cost them to switch. If the change holds up and they can make it work, agree on what changes and who needs the update.".freeze
    PERSONAL_ADVICE = "I’d keep the plan for now. Ask what changed, then talk to the person who’s counting on the original plan before you promise anything new. If you can work it out together, tell everyone affected what you’ve agreed to.".freeze
    WORK_REVISED = "With the team confirming they can accommodate it, I’d revisit the change. If it still solves the problem, agree on exactly what changes and tell everyone working from the original plan. Keep the deadline and any other commitments you haven’t agreed to change.".freeze
    PERSONAL_REVISED = "If the person who was counting on you says they can accommodate it, I’d consider changing the plan. Confirm the new arrangement with everyone affected and keep the parts of the original promise that still apply.".freeze
    WORK_AT_RISK = "I’d keep the agreed plan and tell the collaborator what the switch puts at risk. See if a smaller change can fit. If the full change is essential, bring the affected team in to agree on a new plan before anyone relies on it.".freeze
    PERSONAL_AT_RISK = "I’d keep the original promise for now. Explain what the change would put at risk and see if there’s another way to help. If the plan really needs to change, agree on it with the person counting on you before you commit to something new.".freeze

    def self.reply(text, history:)
      return unless text.is_a?(String) && text.length <= 4_000

      query = text.strip.gsub(/\s+/, " ")
      context = initial_context(query)
      advice = initial_reply(context) if context
      advice ||= revised_advice(query, history)
      return unless advice

      { "text" => advice, "provider" => "rules", "status" => "commitment_advice", "sources" => [] }
    end

    def self.initial_context(query)
      return if query.start_with?("/") || NO_RELIANCE.match?(query)
      return unless ADVICE_QUESTION.match?(query) && CHANGE.match?(query) && RELIANCE.match?(query)

      WORK_CONTEXT.match?(query) ? :work : :personal
    end

    def self.initial_reply(context)
      context == :work ? WORK_ADVICE : PERSONAL_ADVICE
    end

    def self.revised_advice(query, history)
      return unless UPDATE.match?(query) && history.is_a?(Array)

      # Rebuild context from the recent conversation without treating client
      # history as verification, durable state, or authorization.
      context = nil
      history.last(3).each do |turn|
        unless turn.is_a?(Array) && turn.length == 2 && turn.first.is_a?(String) && turn.first.length <= 4_000
          context = nil
          next
        end

        message, response = turn
        message = message.strip.gsub(/\s+/, " ")
        starting_context = initial_context(message)
        if starting_context && response == initial_reply(starting_context)
          context = starting_context
        elsif context.nil? || !response.is_a?(String) || response != update_reply(message, context)
          context = nil
        end
      end
      update_reply(query, context) if context
    end

    def self.update_reply(query, context)
      update = UPDATE.match(query)
      return unless update

      party = update[:party]&.downcase
      return if party && party != (context == :work ? "team" : "person")

      outcome = update[:outcome]
      if AT_RISK.match?(outcome)
        context == :work ? WORK_AT_RISK : PERSONAL_AT_RISK
      elsif CAN_CHANGE.match?(outcome) || (context == :work && STAYS_ON_TRACK.match?(outcome))
        context == :work ? WORK_REVISED : PERSONAL_REVISED
      end
    end
    private_class_method :initial_context, :initial_reply, :revised_advice, :update_reply
  end
end
