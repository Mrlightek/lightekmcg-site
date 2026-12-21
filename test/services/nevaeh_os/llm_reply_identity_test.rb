# frozen_string_literal: true

require "minitest/autorun"
require_relative "../../../app/services/nevaeh_os/llm_reply"

class LlmReplyIdentityTest < Minitest::Test
  def test_answers_a_standalone_name_question_without_a_model_or_persona_lookup
    [ "What's your name?", "What’s your name?", "  WHAT IS YOUR NAME?  " ].each do |query|
      reply = NevaehOs::LlmReply.draft(query, history: [ [ "Earlier topic", "Earlier answer" ] ])

      assert_equal "I’m Nevaeh.", reply.fetch("text")
      assert_equal "identity", reply.fetch("status")
      refute reply.key?("inference")
      refute reply.fetch("draft")
    end
  end

  def test_does_not_match_a_request_that_also_asks_something_else
    refute_match NevaehOs::LlmReply::NAME_QUESTION, "What's your name? Explain lip sync in Studio."
    refute_match NevaehOs::LlmReply::NAME_QUESTION, "Write a scene with the line: What’s your name?"
  end
end
