# frozen_string_literal: true

require "minitest/autorun"
require_relative "../bin/lti_entrypoint"

class TestLightekLTI < Minitest::Test
  def setup
    @lti = LightekLTI.build
  end

  def test_core_lti_capabilities_and_safety_boundaries
    assert_equal 13, LightekCognition::LTI::Engine::FUNDAMENTALS.length
    assert_equal 10, LightekCognition::LTI::Engine::NERD_GANG_TECH_DIVISIONS.length

    @lti.register_language(name: :rust, paradigm: :systems_ownership)
    assert_includes @lti.supported_languages, :rust

    gcd = @lti.optimize_algorithm_gcd(a: 48, b: 18)
    assert_equal 6, gcd[:gcd]

    sub = @lti.design_ipv4_subnet(base_ip: "192.168.10.0", prefix_len: 26, required_hosts: 50)
    assert sub[:fits_requirement]

    db = @lti.benchmark_and_optimize_test_db(row_count: 500, target_key: 499)
    assert db[:results_identical]
    assert_equal 1, db[:indexed_lookup_steps]

    assert_raises(SecurityError) do
      @lti.enforce_authorized_action!(action_type: :modify_prod_infra, authorized: false, target: "prod_db_01")
    end
  end
end
