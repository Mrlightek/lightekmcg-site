# frozen_string_literal: true

module NevaehOs
  module CodingConversation
    module_function

    def call(user:, session:, prompt:, request_id:, model: nil)
      raise ActiveRecord::RecordNotFound unless session.user_id == user.id

      recent = session.coding_messages.where(role: %w[user assistant]).order(id: :desc).limit(6).to_a
      version = recent.first&.id
      raise CodingSession::Changed, "This coding conversation is archived." unless session.status == "active"

      history = recent.reverse.each_slice(2).filter_map do |question, answer|
        next unless question.role == "user" && answer&.role == "assistant"

        [ question.content, answer.content ]
      end
      raise ArgumentError, "Invalid coding request ID" unless CodingMessage::REQUEST_ID.match?(request_id.to_s)

      pending = session.coding_messages.build(role: "assistant")
      options = { prompt: prompt, history: history }
      if model == AiCoder::NativeModel::NAME
        options[:client] = AiCoder::NativeModel.new
      elsif model
        options[:client] = AiCoder::LocalStreamService.new(model: model)
      end
      result = CodingAssistant.call(**options) do |partial|
        pending.stream_content(request_id, partial)
      end
      session.class.transaction do
        session.lock!
        current = session.coding_messages.where(role: %w[user assistant]).maximum(:id)
        if current != version || session.status != "active"
          raise CodingSession::Changed, "This coding conversation changed. Reopen it and retry your prompt."
        end
        if current.nil?
          session.title = prompt.lines.first.to_s.squish.truncate(100).presence || "New coding conversation"
        end

        session.coding_messages.create!(role: "user", content: prompt)
        pending.assign_attributes(content: result.fetch("text"), code_artifacts: result.fetch("files"), metadata: result.fetch("metadata"))
        pending.save!
        languages = result.fetch("files").pluck("language") - [ "Text" ]
        session.update!(language_stack: (session.language_stack + languages).uniq.first(20), updated_at: Time.current)
      end

      transcript(session)
    end

    def summary(session)
      session.as_json(only: %i[id title language_stack status updated_at])
    end

    def transcript(session)
      messages = session.coding_messages.where(role: %w[user assistant]).order(id: :desc).limit(30).reverse
      { "session" => summary(session), "stream" => Turbo::StreamsChannel.signed_stream_name(session.stream_name), "messages" => messages.map do |message|
        message.as_json(only: %i[id role]).merge("content" => message.display_content, "markdown" => message.content, "code_artifacts" => message.display_artifacts)
      end }
    end
  end
end
