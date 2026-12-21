# frozen_string_literal: true

require "minitest/autorun"
require_relative "../../../app/services/nevaeh_os/commitment_advice"

class CommitmentAdviceTest < Minitest::Test
  WORK = "A collaborator asked for a change two hours before launch. Another team is already working from the original plan. What would you do?"
  PERSONAL = "A friend asked me to change my plans. Someone else is counting on me to keep them. What should I do?"
  WORK_UPDATE = "The other team confirmed they can make the change without missing the deadline."
  PERSONAL_UPDATE = "The other person confirmed they can accommodate the change without breaking our promise."

  def test_carries_the_same_commitment_across_work_and_personal_contexts
    work = advice(WORK)
    personal = advice(PERSONAL)

    [ work, personal ].each do |reply|
      assert_equal "commitment_advice", reply.fetch("status")
      assert_equal "rules", reply.fetch("provider")
      assert_match(/keep the (?:agreed )?plan/, reply.fetch("text"))
      refute_match(/Taurus|astrology|house|Qur’an/, reply.fetch("text"))
      refute reply.key?("inference")
      refute reply.key?("action_id")
    end
    assert_match(/what makes the change urgent.*ask the team/, work.fetch("text"))
    assert_match(/what changed.*person who’s counting on/, personal.fetch("text"))
  end

  def test_a_confirmed_update_changes_advice_and_carries_other_commitments_forward
    work = advice(WORK_UPDATE, history: [ [ WORK, advice(WORK).fetch("text") ] ])
    personal = advice(PERSONAL_UPDATE, history: [ [ PERSONAL, advice(PERSONAL).fetch("text") ] ])

    assert_includes work.fetch("text"), "I’d revisit the change"
    assert_includes work.fetch("text"), "Keep the deadline"
    assert_includes personal.fetch("text"), "I’d consider changing the plan"
    assert_includes personal.fetch("text"), "parts of the original promise that still apply"
  end

  def test_does_not_infer_confirmation_from_unrelated_history_or_an_incomplete_update
    history = [ [ WORK, advice(WORK).fetch("text") ] ]
    assert_nil advice(WORK_UPDATE)
    assert_nil advice(WORK_UPDATE, history: [ [ WORK, "An unrelated reply" ] ])
    assert_nil advice(WORK_UPDATE, history: [ [ "Unrelated question", history.last.last ] ])
    assert_nil advice(PERSONAL_UPDATE, history: history)
    assert_nil advice("The other team might accommodate the change.", history: history)
    assert_nil advice("The other team said they can probably make the change without missing the deadline.", history: history)
    assert_nil advice("#{WORK_UPDATE} Actually, they just said they can't.", history: history)
  end

  def test_leaves_execution_and_other_requests_to_their_existing_routes
    assert_nil advice("/search #{WORK}")
    assert_nil advice("Make the last-minute change. The other team is already acting on the original plan.")
    assert_nil advice("What's your name?")
    assert_nil advice("A collaborator wants a last-minute change. What would you do?")
  end

  def test_natural_paraphrases_and_a_change_in_circumstances
    original = "Someone wants us to push back the release. The design team is already working off the agreed plan. What would you recommend?"
    initial = advice(original)
    assert_includes initial.fetch("text"), "keep the agreed plan"

    risk = "They said switching would push the launch back."
    revised = advice(risk, history: [ [ original, initial.fetch("text") ] ])
    assert_includes revised.fetch("text"), "keep the agreed plan"
    assert_includes revised.fetch("text"), "smaller change"

    clearance = "They say they can handle it and still hit the deadline."
    answer = advice(clearance, history: [ [ original, initial.fetch("text") ], [ risk, revised.fetch("text") ] ])
    assert_includes answer.fetch("text"), "I’d revisit the change"
    refute answer.key?("inference")
    refute answer.key?("action_id")
  end

  def test_personal_paraphrase_and_explicit_conflict
    initial = "My friend wants me to switch things up, but someone else is depending on me. How would you handle that?"
    first = advice(initial)
    update = "The other person says they can't make the switch without breaking our promise."
    reply = advice(update, history: [ [ initial, first.fetch("text") ] ])

    assert_includes reply.fetch("text"), "keep the original promise"
    assert_includes reply.fetch("text"), "another way to help"
    assert_nil advice("They said switching would break our promise.", history: [ [ initial, first.fetch("text") ], [ "No idea yet.", nil ] ])
    assert_nil advice("We could change the plan. Nobody is counting on me. What would you recommend?")
  end

  private

  def advice(text, history: [])
    NevaehOs::CommitmentAdvice.reply(text, history: history)
  end
end
