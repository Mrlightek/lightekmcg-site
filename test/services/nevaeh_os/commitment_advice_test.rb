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

    [work, personal].each do |reply|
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
    work = advice(WORK_UPDATE, history: [[WORK, advice(WORK).fetch("text")]])
    personal = advice(PERSONAL_UPDATE, history: [[PERSONAL, advice(PERSONAL).fetch("text")]])

    assert_includes work.fetch("text"), "I’d revisit the change"
    assert_includes work.fetch("text"), "Keep the deadline"
    assert_includes personal.fetch("text"), "I’d consider changing the plan"
    assert_includes personal.fetch("text"), "parts of the original promise that still apply"
  end

  def test_does_not_infer_confirmation_from_unrelated_history_or_an_incomplete_update
    history = [[WORK, advice(WORK).fetch("text")]]
    assert_nil advice(WORK_UPDATE)
    assert_nil advice(WORK_UPDATE, history: [[WORK, "An unrelated reply"]])
    assert_nil advice(WORK_UPDATE, history: [["Unrelated question", history.last.last]])
    assert_nil advice(PERSONAL_UPDATE, history: history)
    assert_nil advice("The other team might accommodate the change.", history: history)
    assert_nil advice("The other team confirmed they cannot make the change without missing the deadline.", history: history)
    assert_nil advice("#{WORK_UPDATE} Actually, they just said they can't.", history: history)
  end

  def test_leaves_execution_and_other_requests_to_their_existing_routes
    assert_nil advice("/search #{WORK}")
    assert_nil advice("Make the last-minute change. The other team is already acting on the original plan.")
    assert_nil advice("What's your name?")
    assert_nil advice("A collaborator wants a last-minute change. What would you do?")
  end

  private

  def advice(text, history: [])
    NevaehOs::CommitmentAdvice.reply(text, history: history)
  end
end
