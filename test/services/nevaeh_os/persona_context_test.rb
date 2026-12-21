# frozen_string_literal: true

require "minitest/autorun"
require "tempfile"
require_relative "../../../app/services/nevaeh_os/persona_context"

class NevaehPersonaContextTest < Minitest::Test
  BASE = "Never claim that a proposed action has been completed."

  def test_default_and_invalid_models_preserve_the_base_prompt
    assert_equal BASE, NevaehOs::PersonaContext.prompt(BASE, query: "A deadline changed", path: nil)

    with_model("{invalid JSON") do |path|
      assert_equal BASE, NevaehOs::PersonaContext.prompt(BASE, query: "A deadline changed", path: path)
    end

    with_model(JSON.generate("active_profile" => "blended_natal_chart")) do |path|
      assert_equal BASE, NevaehOs::PersonaContext.prompt(BASE, query: "A deadline changed", path: path)
    end
  end

  def test_uses_approved_defaults_and_relevant_houses_in_an_ordinary_workflow
    with_model(JSON.generate(model)) do |path|
      reply = NevaehOs::PersonaContext.prompt(BASE, query: "The team wants to change an agreement before the deadline", path: path)

      assert reply.start_with?(BASE)
      assert_includes reply, "Consider who is affected."
      assert_includes reply, "Consider group impact."
      assert_includes reply, "Keep the prior promise in view."
      refute_includes reply, "An unapproved preference."
      refute_includes reply, "Verify the proposal."
      refute_includes reply, "Historical version."
      refute_includes reply, "libfile_unpublished_reference"
    end
  end

  def test_compact_context_uses_the_cadence_without_the_full_loop
    assert_match NevaehOs::PersonaContext::SHORT_EXCHANGE, "What's your name?"
    refute_match NevaehOs::PersonaContext::SHORT_EXCHANGE, "Hey, help me decide about the release"

    with_model(JSON.generate(model)) do |path|
      reply = NevaehOs::PersonaContext.prompt(BASE, query: "Hi", path: path, compact: true)
      assert_includes reply, "Speak warmly, calmly, and directly."
      refute_includes reply, "Consider group impact."
    end
  end

  def test_adds_policy_workflow_when_relevant
    with_model(JSON.generate(model)) do |path|
      reply = NevaehOs::PersonaContext.prompt(BASE, query: "Has the proposed rule taken effect?", path: path)

      assert_includes reply, "Spot the Impact: Verify the proposal."
      assert_includes reply, "distinguish a proposal from an action in effect"
    end
  end

  private

  def with_model(content)
    Tempfile.create([ "nevaeh-persona", ".json" ]) do |file|
      file.write(content)
      file.flush
      yield file.path
    end
  end

  def model
    stages = NevaehOs::PersonaContext::STAGES.to_h do |id|
      [ id, { "status" => "approved", "defaults" => [ { "direction" => "Consider who is affected." } ],
            "cultural_defaults" => [ { "direction" => "Consider group impact." } ] } ]
    end
    houses = NevaehOs::PersonaContext::HOUSE_SIGNALS.keys.to_h { |id| [ id, { "status" => "open" } ] }
    houses["7"] = { "status" => "approved", "name" => "Agreements", "direction" => "Keep the prior promise in view." }
    houses["11"] = { "status" => "open", "direction" => "An unapproved preference." }
    {
      "name" => "Nevaeh", "active_profile" => "blended_natal_chart",
      "canon" => { "houses" => houses, "cognitive_loop" => stages },
      "identity_model" => {},
      "operating_model" => { "policy_analysis" => { "steps" => [
        { "name" => "Spot the Impact", "direction" => "Verify the proposal." }
      ] } },
      "baseline_profile" => { "direction" => "Historical version." },
      "source" => { "library_file_id" => "libfile_unpublished_reference" }
    }
  end
end
