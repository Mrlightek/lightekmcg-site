# frozen_string_literal: true

require "minitest/autorun"
require_relative "../../../app/services/nevaeh_os/announcement_rewrite"

class AnnouncementRewriteTest < Minitest::Test
  REQUEST = "Rewrite this announcement for creators. Make it warmer and keep the deadline clear."
  SOURCE = "Please be advised that submissions close December 12 at 5 p.m. ET. Late entries are not eligible.\n\nUpload at https://example.test/creators?round=2."

  def test_composes_locally_and_keeps_the_deadline_and_terms
    result = NevaehOs::AnnouncementRewrite.reply("#{REQUEST}\n\n#{SOURCE}", history: [])

    assert_equal "rules_draft", result.fetch("status")
    assert_equal "rules", result.fetch("provider")
    assert_match(/\A(?:Hi|Hello) creators,\n\n(?:A quick update|Here’s an update): submissions close December 12 at 5 p\.m\. ET\. Late entries are not eligible\.\n\nUpload at https:\/\/example\.test\/creators\?round=2\.\z/, result.fetch("text"))
    refute result.key?("inference")
  end

  def test_requests_missing_copy_and_uses_the_next_message
    request = NevaehOs::AnnouncementRewrite.reply(REQUEST, history: [])
    assert_equal "announcement_source_needed", request.fetch("status")

    answer = NevaehOs::AnnouncementRewrite.reply("Announcement:\n#{SOURCE}", history: [ [ REQUEST, request.fetch("text") ] ])
    assert_equal "rules_draft", answer.fetch("status")
    assert_includes answer.fetch("text"), "December 12 at 5 p.m. ET"
    assert_nil NevaehOs::AnnouncementRewrite.reply("What's your name?", history: [ [ REQUEST, request.fetch("text") ] ])
  end

  def test_only_claims_the_supported_rewrite
    assert_nil NevaehOs::AnnouncementRewrite.reply("Rewrite the plot of my film.", history: [])
    assert_nil NevaehOs::AnnouncementRewrite.reply("Rewrite this announcement and publish it.", history: [])
    assert_nil NevaehOs::AnnouncementRewrite.reply("Announcement: #{SOURCE}", history: [])
    assert_nil NevaehOs::AnnouncementRewrite.reply("Rewrite this announcement:\n#{'x' * 4_001}", history: [])
  end

  def test_keeps_an_existing_creators_audience_and_checks_for_body
    answer = NevaehOs::AnnouncementRewrite.reply("Rewrite this announcement:\nDear creators,\nSubmit a draft by Friday.", history: [])
    assert_match(/\A(?:Hi|Hello) creators,\n\nSubmit a draft by Friday\.\z/, answer.fetch("text"))
    blank = NevaehOs::AnnouncementRewrite.reply("Rewrite this announcement:\nDear creators,", history: [])
    assert_equal "announcement_source_needed", blank.fetch("status")
  end

  def test_only_renders_static_template_and_preserves_literal_user_text
    payload = "Deadline: Friday. Use {{ contact }} and {% assign x = 'changed' %} as examples."
    query = "Rewrite this announcement for creators:\n#{payload}"
    answer = NevaehOs::AnnouncementRewrite.reply(query, history: [])
    assert answer.fetch("text").end_with?(payload)
    assert_equal answer, NevaehOs::AnnouncementRewrite.reply(query, history: [])
  end

  def test_uses_curated_grammar_variation_without_editing_facts
    variants = (1..15).map do |i|
      result = NevaehOs::AnnouncementRewrite.reply("Rewrite this announcement:\nDeadline: December #{i}.", history: [])
      assert result.fetch("text").end_with?("Deadline: December #{i}.")
      result.fetch("text").lines.first
    end
    assert_equal [ "Hello everyone,\n", "Hi everyone,\n" ], variants.uniq.sort
  end

  def test_keeps_one_greeting_and_preserves_the_deadline_label
    answer = NevaehOs::AnnouncementRewrite.reply("Rewrite this announcement for creators:\nDear creators,\nDeadline: Friday at 7 p.m. CT.", history: [])
    assert_match(/\A(?:Hi|Hello) creators,\n\nDeadline: Friday at 7 p\.m\. CT\.\z/, answer.fetch("text"))
  end
end
