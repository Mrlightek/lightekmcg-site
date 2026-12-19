# frozen_string_literal: true

require "test_helper"
require "minitest/mock"
require "open3"
require "rbconfig"
require_relative "../support/authenticated_integration_session"

class NevaehBrainTest < ActionDispatch::IntegrationTest
  include AuthenticatedIntegrationSession

  setup do
    @password = "synthetic-brain-review-password"
    @actor = User.create!(role: "super_admin", first_name: "Synthetic", last_name: "Brain",
      email_address: "brain-#{SecureRandom.hex(8)}@example.test", password: @password)
    @site = DymondSite::Site.create!(tenant: @actor, name: "Brain review",
      host: "brain-#{SecureRandom.hex(6)}.example.test")
    host! @site.host
  end

  test "local UTM requires owner confirmation and cannot use generic provisioning" do
    sign_in_with_password(self, @actor, password: @password)
    label = "local-#{SecureRandom.hex(4)}"
    evidence = {"image_sha256" => "a" * 64, "ssh_key_sha256" => "b" * 64,
      "utm_version" => "4.0", "host_memory_mib" => 8192, "image_virtual_bytes" => 4 * 1024**3, "free_disk_gib" => 80}
    Gatekeeper::LocalUtmProvisioning.stub(:enabled?, true) do
      Gatekeeper::LocalUtmProvisioning.stub(:host_call, ->(operation, *) { assert_equal "preflight", operation; evidence }) do
        Llm::Client.stub(:chat, ->(*) { flunk "Local provisioning must be native" }) do
          result = ask_brain("Spin up server #{label} on my Mac with 2 GB RAM and 20 GB storage").fetch("brain_result")
          request = ProvisioningRequest.find(result.fetch("provisioning_request_id"))
          assert_equal "awaiting_approval", request.execution_status
          assert_equal dashboard_local_utm_request_path(request), result.fetch("review_path")
          assert_equal false, result.fetch("agent_enrollment_verified")
          post approve_dashboard_provisioning_request_path(request)
          assert_response :forbidden
          post approve_dashboard_local_utm_request_path(request), params: {confirmation: "wrong"}
          assert_response :redirect
          assert_equal "pending", request.reload.approval_status
          calls = []
          Gatekeeper::LocalUtmJob.stub(:perform_later, ->(id) { calls << id }) do
            2.times { post approve_dashboard_local_utm_request_path(request), params: {confirmation: label} }
          end
          assert_equal [request.id], calls
          assert_equal "queued", request.reload.execution_status
          assert_equal "queued", ask_brain("Track local server #{label}").dig("brain_result", "execution_status")
        end
      end
    end
  end

  test "local UTM enrollment binds the approved receipt and consumes only its own credential" do
    config = {"endpoint" => "https://example.test/gatekeeper/device", "package" => "https://example.test/agent.deb",
      "sha256" => "a" * 64, "source_ip" => "127.0.0.1", "guest_subnet" => "10.231.127.0/24"}
    key = Gatekeeper::LocalUtmProvisioning::KEY
    enrollment = Gatekeeper::LocalUtmEnrollment
    label = "local-#{SecureRandom.hex(4)}"
    address = "10.231.127.23"
    request = ProvisioningRequest.create!(owner: @actor, node_label: label, requested_node_count: 1,
      approval_status: "approved", execution_status: "provisioning", metadata: {key => {"enrollment_config" => config}})
    Gatekeeper::LocalUtmProvisioning.stub(:enabled?, true) do
      enrollment.stub(:configuration!, config) do
        token = enrollment.issue!(request).fetch("bootstrap").fetch("bootstrap_token")
        refute_includes request.reload.metadata.to_json, token
        args = {request_id: request.id, token: token, remote_ip: "127.0.0.1", guest_ip: address}
        assert_raises(Gatekeeper::CloudBootstrap::Denied) { enrollment.exchange!(**args.merge(remote_ip: "127.0.0.2")) }
        assert_raises(Gatekeeper::CloudBootstrap::Denied) { enrollment.exchange!(**args.merge(guest_ip: "8.8.8.8")) }
        assert_raises(Gatekeeper::CloudBootstrap::Denied) { Gatekeeper::CloudBootstrap.exchange!(**args.except(:guest_ip)) }
        assert_raises(Gatekeeper::CloudBootstrap::Pending) { enrollment.exchange!(**args) }
        assert_nil request.reload.gatekeeper_node_id
        request.update!(execution_status: "succeeded", metadata: request.metadata.deep_merge(key => {"receipt" => {
          "request_id" => request.id, "vm_id" => SecureRandom.uuid, "state" => "started"}}))
        assert_raises(Gatekeeper::CloudBootstrap::Denied) { enrollment.exchange!(**args.merge(token: "b" * 64)) }
        credentials = enrollment.exchange!(**args)
        node = request.reload.gatekeeper_node
        assert_equal @actor, node.owner
        assert_equal "lightek-owned", node.provider
        assert_equal address, node.ip_address
        assert_equal credentials.fetch("identifier"), node.cloud_device.identifier
        assert node.cloud_device.managed_monitoring_enabled?
        assert_equal "credentials_issued_awaiting_fresh_telemetry", enrollment.status(request)
        refute_includes request.metadata.to_json, credentials.fetch("token")
        assert_raises(Gatekeeper::CloudBootstrap::Denied) { enrollment.exchange!(**args) }
      end
    end
  end

  test "brain profile requires an authenticated session and cannot be overwritten by inputs" do
    post "/api/nevaeh/execute", params: { capability: "nevaeh.brain.profile", payload: {} }, as: :json
    refute response.successful?
    sign_in_with_password(self, @actor, password: @password)
    post "/api/nevaeh/execute", params: { capability: "nevaeh.brain.profile", payload: {} }, as: :json
    assert_response :ok
    assert_equal "Allah", response.parsed_body.dig("result", "ultimate_origin")
    post "/api/nevaeh/execute", params: { capability: "nevaeh.brain.experience", payload: {} }, as: :json
    assert_response :ok
    assert_equal "nevaeh_os_actions", response.parsed_body.dig("result", "source")
    assert_empty response.parsed_body.dig("result", "episodes")
    post "/api/nevaeh/execute", params: { capability: "nevaeh.brain.profile", payload: { ultimate_origin: "changed" } }, as: :json
    assert_response :unprocessable_entity
  end

  test "cross domain projection has no payment or action side effects" do
    sign_in_with_password(self, @actor, password: @password)
    payload = {
      starting_cash: "1000", other_monthly_income: "500", other_monthly_expenses: "100",
      monthly_ad_spend: "100", monthly_ad_revenue: "400", monthly_cloud_cost: "50",
      cpu_utilization: "0.5", memory_utilization: "0.6", growth_factor: "1.5",
      optimization_headroom_pct: "20", voltage_v: "12", current_a: "5",
      active_hours_per_day: "10", battery_wh: "1000", electricity_usd_kwh: "0.20",
      gross_margin_rate: "0.5", months: 3
    }
    assert_no_difference ["DymondBank::Transaction.count", "NevaehOsAction.count"] do
      post "/api/nevaeh/execute", params: { capability: "money.brain.operating_plan", payload: payload }, as: :json
      assert_response :ok
      result = response.parsed_body.fetch("result")
      assert_equal "2339.2", result.dig("finance", "ending_cash")
      assert_equal false, result.fetch("funds_moved")
      assert_equal false, result.fetch("verified_revenue")
    end
    post "/api/nevaeh/execute", params: { capability: "money.brain.operating_plan", payload: payload.merge(approve_payout: true) }, as: :json
    assert_response :unprocessable_entity
  end

  test "dashboard conversations use actual native engines with Ollama disabled" do
    previous = ENV["LLM_ENABLED"]
    sign_in_with_password(self, @actor, password: @password)
    ENV["LLM_ENABLED"] = "false"
    Llm::Client.stub(:chat, ->(*) { flunk "Native brain must never call Ollama" }) do
      assert_no_difference ["DymondBank::Transaction.count", "NevaehOsAction.count"] do
        catalog = ask_brain("Nevaeh, identify your available intelligence systems, explain what each contributes to your reasoning, and assess your readiness to complete LTI Mission 001. Distinguish capabilities you can actually execute from capabilities you only have knowledge of.")
        assert_equal "native", catalog.fetch("provider")
        assert_includes catalog.fetch("text"), "Mission 001 is not complete"
        assert_equal "inventory_only", catalog.fetch("brain_result").find { |row| row["system"] == "Nerd Gang" }.fetch("status")
        short_catalog = ask_brain("Nevaeh, identify your available intelligence systems and assess your readiness for LTI Mission 001.")
        assert_equal "native", short_catalog.fetch("provider")
        assert_equal catalog.fetch("brain_result"), short_catalog.fetch("brain_result")
        assert_includes short_catalog.fetch("text"), "Mission 001 is not complete"
        assert_equal catalog.fetch("brain_result"), ask_brain("List your available intelligence systems").fetch("brain_result")
        assert_equal catalog.fetch("brain_result"), ask_brain("/brain catalog").fetch("brain_result")
        assert_nil NevaehOs::BrainConversation.recognize("Identify your available intelligence systems, then deploy the repository")
        assert_equal "Allah", ask_brain("/brain profile").dig("brain_result", "ultimate_origin")
        assert_equal 6, ask_brain("Calculate GCD of 48 and 18").dig("brain_result", "gcd")
        power = ask_brain('/brain lsi {"voltage_v":12,"current_a":5,"active_hours_per_day":10,"battery_wh":1000}')
        assert_equal 600.0, power.dig("brain_result", "daily_energy_wh")
        ad = ask_brain('/brain lmi {"spend_usd":"100","gross_revenue_usd":"400","gross_margin_rate":"0.5"}')
        assert_equal 100.0, ad.dig("brain_result", "net_margin_contribution_usd")
        cash = ask_brain('/brain lfi {"monthly_income":"500","monthly_expenses":"100","starting_cash":"1000","months":3}')
        assert_equal "2200.0", cash.dig("brain_result", "ending_cash")
        evaluated = ask_brain("Benchmark GCD of 1071 and 462").fetch("brain_result")
        assert_equal "evaluated", evaluated.fetch("status")
        assert_equal 21, evaluated.dig("trial", "gcd")
        assert evaluated.fetch("held_out").all? { |row| row.fetch("verified") }
        assert evaluated.fetch("iteration_counts_improved")
        assert_not evaluated.fetch("approved")
        assert_not evaluated.fetch("retained")
        assert_not evaluated.fetch("mission_001_completed")
        assert_empty ask_brain("/brain experience").dig("brain_result", "episodes")
        assert_equal "inventory_only", ask_brain("/brain nerd-gang").dig("brain_result", "status")
        assert_equal "needs_input", ask_brain('/brain lrsi {"a":1,"b":1,"hq_approved":true}').fetch("status")
        assert_equal "needs_input", ask_brain('/brain lti {"a":0,"b":1}').fetch("status")
        assert_equal "needs_input", ask_brain("/brain lti {not json}").fetch("status")
      end
      ENV["LLM_ENABLED"] = "true"
      assert_equal "native", ask_brain("Calculate GCD of 270 and 192").fetch("provider")
    end
  ensure
    ENV["LLM_ENABLED"] = previous
  end

  test "native language selects calculation domains and asks for missing inputs instead of inventing values" do
    previous = ENV["LLM_ENABLED"]
    sign_in_with_password(self, @actor, password: @password)
    ENV["LLM_ENABLED"] = "false"
    Llm::Client.stub(:chat, ->(*) { flunk "Native brain must never call Ollama" }) do
      assert_no_difference ["DymondBank::Transaction.count", "NevaehOsAction.count"] do
        assert_nil NevaehOs::BrainConversation.recognize("Build a website about cash flow")
        assert_nil NevaehOs::BrainConversation.recognize("Do not calculate power draw")
        request = "Prepare an operating plan."
        missing = ask_brain(request)
        assert_equal "native", missing.fetch("provider")
        assert_equal "needs_input", missing.fetch("status")
        assert_equal %w[LTI LSI LMI LFI], missing.dig("brain_result", "systems")
        assert_equal false, missing.dig("brain_result", "live_data_connected")
        assert_equal 17, missing.dig("brain_result", "missing_inputs").size
        assert_empty missing.dig("brain_result", "accepted_inputs")

        power = ask_brain("Calculate power draw and battery requirements: voltage 12 volts, current draw 5 amps, active time 10 hours per day, battery capacity 1000 Wh.")
        assert_equal 600.0, power.dig("brain_result", "daily_energy_wh")
        assert_includes power.fetch("text"), "LSI estimates"
        ad = ask_brain("Analyze advertising economics: ad spend $100, gross revenue $400, gross margin 50%.")
        assert_equal 100.0, ad.dig("brain_result", "net_margin_contribution_usd")
        assert_includes ad.fetch("text"), "not verified revenue"
        cash = ask_brain("Forecast cash flow over 3 months: starting cash $1,000, monthly income $500, monthly expenses $100.")
        assert_equal "2200.0", cash.dig("brain_result", "ending_cash")
        assert_includes cash.fetch("text"), "$2200.00"

        incomplete = ask_brain("Calculate power draw: voltage 12 volts, current draw 5 amps, active time 10 hours per day, battery capacity 1 kWh.")
        assert_equal "needs_input", incomplete.fetch("status")
        assert_equal ["battery_wh"], incomplete.dig("brain_result", "missing_inputs").map { |item| item.fetch("field") }
        ambiguous = ask_brain("Forecast cash flow over 3 months: starting cash $1000, monthly income $500, monthly income $600, monthly expenses $100.")
        assert_equal "needs_input", ambiguous.fetch("status")
        assert_includes ambiguous.fetch("text"), "Conflicting values"
        negative = ask_brain("Forecast cash flow over 3 months: starting cash -$1000, monthly income $500, monthly expenses $100.")
        assert_equal "needs_input", negative.fetch("status")
        assert_equal ["starting_cash"], negative.dig("brain_result", "missing_inputs").map { |item| item.fetch("field") }

        scenario = "Prepare an operating plan for 3 months: starting cash $1000, other monthly income $500, other monthly expenses $100, " \
          "monthly ad spend $100, monthly gross ad revenue $400, monthly cloud cost $50, CPU utilization 50%, memory utilization 60%, " \
          "growth factor 1.5x, optimization headroom 20%, voltage 12 volts, current draw 5 amps, active time 10 hours per day, " \
          "battery capacity 1000 Wh, electricity rate $0.20 per kWh, gross margin 50%."
        plan = ask_brain(scenario)
        assert_equal "native", plan.fetch("provider")
        assert_equal "2339.2", plan.dig("brain_result", "finance", "ending_cash")
        assert_equal "read_only", plan.dig("brain_result", "authorization")
        assert_equal false, plan.dig("brain_result", "funds_moved")
        assert_equal false, plan.dig("brain_result", "production_changes")
        assert_includes plan.fetch("text"), "$2339.20"
        assert_includes plan.fetch("text"), "LTI, LSI, LMI and LFI"

        changed = ask_brain(scenario.sub("starting cash $1000", "starting cash $2000"))
        assert_equal "3339.2", changed.dig("brain_result", "finance", "ending_cash")
      end
    end
  ensure
    ENV["LLM_ENABLED"] = previous
  end

  test "incomplete native scenarios persist across requests and cannot cross websites" do
    sign_in_with_password(self, @actor, password: @password)
    Llm::Client.stub(:chat, ->(*) { flunk "Native scenario must not call Ollama" }) do
      initial = ask_brain("Forecast cash flow over 3 months: starting cash $1000.")
      id = initial.dig("brain_result", "scenario_id")
      assert id
      saved = NevaehTaskDialogue.find(id)
      assert saved.native_brain?
      assert_equal "1000", saved.plan.first.dig("inputs", "starting_cash")
      partial = ask_brain("Continue scenario ##{id}: monthly income $500.")
      assert_equal ["monthly_expenses"], partial.dig("brain_result", "missing_inputs").pluck("field")
      assert_equal "500", saved.reload.plan.first.dig("inputs", "monthly_income")
      conflict = ask_brain("Continue scenario ##{id}: monthly income $800.")
      assert_equal "needs_input", conflict.fetch("status")
      assert_equal "500", saved.reload.plan.first.dig("inputs", "monthly_income")
      completed = ask_brain("Continue scenario ##{id}: monthly expenses $100.")
      assert_equal "2200.0", completed.dig("brain_result", "ending_cash")
      assert_equal "ready", saved.reload.status
      corrected = ask_brain("Correct scenario ##{id}: monthly income $600.")
      assert_equal "2500.0", corrected.dig("brain_result", "ending_cash")
      other_site = DymondSite::Site.create!(tenant: @actor, name: "Other test site", host: "other-#{SecureRandom.hex(6)}.example.test")
      post "/dashboard/nevaeh/ask", params: {q: "Continue scenario ##{id}: monthly expenses $10.", request_key: SecureRandom.uuid,
        agent: "nevaeh", mode: "converse", page_context: {path: "/dashboard", site_id: other_site.id}}, as: :json
      assert_response :not_found
      assert_equal "100", saved.reload.plan.first.dig("inputs", "monthly_expenses")
      assert_equal "cancelled", ask_brain("Cancel scenario ##{id}").fetch("status")
    end
  end

  test "live operating review uses real scoped records without moving funds or inventing missing metrics" do
    sign_in_with_password(self, @actor, password: @password)
    key = Base64.strict_encode64(SecureRandom.random_bytes(32))
    LightekVault::MasterKey.stub(:resolve!, key) do
      book = LightekAccounting::Book.create!(employer: @actor, name: "Synthetic ledger", timezone: "Etc/UTC")
      date = Time.current.utc.to_date.prev_month.beginning_of_month
      bank = book.bank_accounts.new(name: "Synthetic account", opening_on: date)
      bank.data = {"opening_cents" => 0, "last_four" => "1234"}
      bank.save!
      [[100_000, "Sales"], [-25_000, "Advertising"], [-5_000, nil]].each do |amount, name|
        row = book.transactions.new(bank_account: bank, posted_on: date, source_key: SecureRandom.uuid,
          category: name && book.categories.find_by!(name: name))
        row.data = {"amount_cents" => amount, "description" => "private fixture"}
        row.save!
      end
      server = NetworkManagedDevice.create!(owner: @actor, name: "Synthetic server", identifier: SecureRandom.uuid,
        device_type: "server", status: "active", enrolled_at: 1.hour.ago, last_seen_at: Time.current, managed_monitoring_enabled: true)
      ItServices::DeviceTelemetry.record!(device: server, payload: {"cpu_percent" => 40, "memory_percent" => 65})
      other = User.create!(role: "super_admin", first_name: "Other", last_name: "Actor",
        email_address: "evidence-#{SecureRandom.hex(6)}@example.test", password: @password)
      foreign_device = NetworkManagedDevice.create!(owner: other, name: "Foreign test server", identifier: SecureRandom.uuid,
        device_type: "server", status: "active", enrolled_at: 1.hour.ago, last_seen_at: Time.current, managed_monitoring_enabled: true)
      ItServices::DeviceTelemetry.record!(device: foreign_device, payload: {"cpu_percent" => 99, "memory_percent" => 99})

      comparison = LightekGrowth::Comparison.create!(site: @site, created_by: @actor, request_key: SecureRandom.uuid,
        name: "Synthetic comparison", hypothesis: "Compare meaningful copy", variable: "message", starts_on: Date.current - 5, ends_on: Date.current + 1)
      %w[control challenger].each do |label|
        campaign = LightekMarketing::Campaign.create!(site: @site, name: label, channel: "social", status: "draft")
        link = LightekGrowth::Link.create!(site: @site, campaign: campaign, created_by: @actor,
          label: label, source: "test", medium: "social", destination_path: "/")
        comparison.arms.create!(campaign: campaign, link: link, label: label,
          content_digest: campaign.content_digest, creative_snapshot: {"campaign_name" => label})
        LightekGrowth::Visit.create!(site: @site, link: link)
      end
      Llm::Client.stub(:chat, ->(*) { flunk "Evidence review must not call Ollama" }) do
        assert_no_difference ["DymondBank::Transaction.count", "LightekAccounting::Transaction.count", "LightekGrowth::PerformanceReview.count", "NevaehOsAction.count"] do
          reply = ask_brain("Nevaeh, analyze Lightek's operating expenses, infrastructure utilization and advertising performance. Determine how we can improve profitability without purchasing unnecessary hardware.")
          result = reply.fetch("brain_result")
          assert_equal "evidence_review", result.fetch("status")
          assert_equal 75_000, result.dig("evidence", "finance", "profit_cents")
          assert_equal 1, result.dig("evidence", "finance", "uncategorized_count")
          assert_equal [server.id], result.dig("evidence", "capacity", "observations").pluck("device_id")
          assert_equal 65, result.dig("evidence", "capacity", "observations", 0, "memory_percent")
          assert_equal comparison.id, result.dig("evidence", "advertising", "comparison_id")
          assert_nil result.dig("evidence", "advertising", "roas")
          assert_equal "not_connected", result.dig("evidence", "energy", "status")
          assert_equal "not_calculated", result.fetch("forecast")
          assert_equal false, result.fetch("funds_moved")
          refute_includes reply.fetch("text"), "private fixture"
        end
        single = ask_brain("Review live infrastructure utilization").fetch("brain_result")
        assert_equal ["capacity"], single.fetch("selected_domains")
        refute single.fetch("evidence").key?("finance")
        own = ask_brain("Review my live operating evidence").fetch("brain_result")
        assert_equal "explicit_signed_in_account", own.dig("evidence", "finance", "account_scope_basis")
        assert_equal "explicit_signed_in_account", own.dig("evidence", "capacity", "account_scope_basis")
        assert_equal [server.id], own.dig("evidence", "capacity", "observations").pluck("device_id")
        assert_equal comparison.id, own.dig("evidence", "advertising", "comparison_id")

        # Legacy platform site without a User tenant: no implicit super-admin
        # fallback, and never disclose a different registered operator's devices.
        @site.stub(:tenant, nil) do
          LightekPwa::Policy.stub(:platform_operator, nil) do
            assert_equal [nil, nil], NevaehOs::BrainEvidence.account_context(@actor, @site, explicit: false)
            assert_equal [@actor, "explicit_signed_in_account"], NevaehOs::BrainEvidence.account_context(@actor, @site, explicit: true)
          end
          LightekPwa::Policy.stub(:platform_operator, other) do
            assert_equal [nil, nil], NevaehOs::BrainEvidence.account_context(@actor, @site, explicit: false)
          end
          LightekPwa::Policy.stub(:platform_operator, @actor) do
            employer, basis = NevaehOs::BrainEvidence.account_context(@actor, @site, explicit: false)
            assert_equal [@actor, "registered_platform_operator"], [employer, basis]
            finance = NevaehOs::BrainEvidence.accounting(@actor, employer, book.id, Time.current, basis: basis)
            assert_equal 75_000, finance.fetch(:profit_cents)
            capacity = NevaehOs::BrainEvidence.capacity(@actor, employer, Time.current, basis: basis)
            assert_equal [server.id], capacity.fetch(:observations).pluck(:device_id)
          end
        end
        @site.stub(:tenant, other) do
          employer, basis = NevaehOs::BrainEvidence.account_context(@actor, @site, explicit: false)
          assert_equal [other, "website_user_tenant"], [employer, basis]
          assert_equal "unavailable", NevaehOs::BrainEvidence.capacity(@actor, employer, Time.current, basis: basis).fetch(:status)
        end
      end
    end
    @actor.sessions.update_all(mfa_verified_at: 13.hours.ago)
    post "/dashboard/nevaeh/ask", params: {q: "Review live operating evidence", request_key: SecureRandom.uuid,
      agent: "nevaeh", mode: "converse", page_context: {path: "/dashboard"}}, as: :json
    refute response.successful?
  end

  test "LTI engineering registry and bounded calculations run natively without side effects" do
    previous = ENV["LLM_ENABLED"]
    ENV["LLM_ENABLED"] = "false"
    sign_in_with_password(self, @actor, password: @password)
    Llm::Client.stub(:chat, ->(*) { flunk "LTI engineering must not call Ollama" }) do
      assert_no_difference ["DymondBank::Transaction.count", "GatekeeperNode.count", "GatekeeperOperation.count", "NevaehOsAction.count"] do
        catalog = ask_brain("Show LTI engineering divisions and capabilities")
        assert_equal "native", catalog.fetch("provider")
        divisions = catalog.fetch("brain_result")
        assert_equal 9, divisions.length
        assert_equal 9, divisions.pluck("id").uniq.length
        assert_empty divisions.find { |row| row["id"] == "devops_release_engineering" }.fetch("contracts")
        assert_equal divisions, ask_brain("/brain engineering").fetch("brain_result")
        subnet = ask_brain("Design subnet 192.168.1.42/24 for 100 hosts").fetch("brain_result")
        assert_equal "192.168.1.0/24", subnet.fetch("cidr")
        assert_equal 254, subnet.fetch("usable_hosts")
        assert_equal "192.168.1.1", subnet.fetch("first_usable")
        assert_equal "192.168.1.254", subnet.fetch("last_usable")
        assert_equal "192.168.1.255", subnet.fetch("broadcast")
        assert subnet.fetch("fits_requirement")
        refute subnet.fetch("network_changed")
        small = ask_brain("Design subnet 192.168.1.0/28 for 100 hosts").fetch("brain_result")
        refute small.fetch("fits_requirement")
        assert_equal 25, small.fetch("recommended_prefix")
        assert_equal "needs_input", ask_brain("Design subnet 999.168.1.0/24 for 100 hosts").fetch("status")
        capacity = ask_brain('/brain capacity {"current_cpu_percent":50,"current_memory_percent":60,"growth_factor":1.5,"optimization_headroom_percent":20}').fetch("brain_result")
        assert_equal 72.0, capacity.fetch("projected_peak_percent")
        assert_equal 90.0, capacity.fetch("projected_demand_before_optimization_percent")
        refute capacity.fetch("threshold_exceeded")
        refute capacity.fetch("funds_moved")
        hardware = ask_brain('/brain hardware {"available":{"cpu_cores":2,"memory_mb":2048,"storage_gb":20},"required":{"cpu_cores":4,"memory_mb":2048,"storage_gb":20}}').fetch("brain_result")
        refute hardware.fetch("meets_supplied_requirements")
        refute hardware.fetch("physical_compatibility_verified")
        assert_equal ["cpu_cores"], hardware.fetch("mismatches").pluck("spec")
        assert_equal "needs_input", ask_brain('/brain hardware {"available":null,"required":{}}').fetch("status")
      end
    end
  ensure
    ENV["LLM_ENABLED"] = previous
  end

  test "cloud fleet registration and native review reuse authenticated device evidence" do
    sign_in_with_password(self, @actor, password: @password)
    post register_dashboard_cloud_fleet_path, params: {name: "utm-#{SecureRandom.hex(4)}", address: "192.168.250.49"}
    assert_response :created
    token = Nokogiri::HTML(response.body).at_css("#cloud-enrollment-token").text
    node = GatekeeperNode.find_by!(ip_address: "192.168.250.49")
    device = node.cloud_device
    assert device.authenticate_enrollment_token?(token)
    assert_nil node.provider_resource_id
    assert_equal "unknown", node.status
    device.update!(status: "active", enrolled_at: 1.hour.ago, last_seen_at: Time.current)
    ItServices::DeviceTelemetry.record!(device: device, payload: {"cpu_percent" => 92, "memory_percent" => 31})
    Llm::Client.stub(:chat, ->(*) { flunk "Fleet review must not call Ollama" }) do
      result = ask_brain("Review Lightek cloud fleet node ##{node.id}").fetch("brain_result")
      assert_equal "agent_reported", result.dig("nodes", 0, "telemetry", "status")
      assert_equal 92, result.dig("nodes", 0, "telemetry", "metrics", "cpu_percent")
      assert_equal "investigate_sustained_utilization", result.dig("recommendations", 0, "action")
      refute_includes result.to_json, token
      refute result.fetch("production_changes")
      assert_no_difference ["GatekeeperNode.count", "GatekeeperOperation.count", "ItDeviceMaintenanceAction.count", "DymondBank::Transaction.count"] do
        growth = ask_brain("Assess infrastructure for 5000 new customers").fetch("brain_result")
        assert_equal 5000, growth.fetch("additional_customers")
        assert_equal "not_calculated", growth.fetch("forecast")
        assert_equal "not_established", growth.fetch("readiness")
        assert_equal "deferred_pending_evidence", growth.fetch("purchase_recommendation")
        sample = growth.fetch("observations").find { |row| row["id"] == node.id }
        assert_equal 92, sample.dig("telemetry", "metrics", "cpu_percent")
        assert_nil sample.dig("telemetry", "metrics", "disk_percent")
        refute growth.fetch("production_changes")
        refute growth.fetch("provider_requests_sent")
        refute_includes growth.to_json, token
      end
      assert_equal dashboard_cloud_fleet_path, result.fetch("review_path")
      assert_no_difference ["GatekeeperOperation.count", "ItDeviceMaintenanceAction.count"] do
        named = ask_brain("Nevaeh, how is server #{node.name.upcase}?")
        assert_equal "cloud_fleet_review", named.fetch("status")
        assert_equal node.id, named.dig("brain_result", "nodes", 0, "id")
        guide = ask_brain("Check my server health")
        assert_equal dashboard_cloud_fleet_path(anchor: "cloud-checks"), guide.dig("brain_result", "review_path")
        connection = ask_brain("Connect an existing server")
        assert_equal dashboard_cloud_fleet_path(anchor: "cloud-connect"), connection.dig("brain_result", "review_path")
        missing = ask_brain("Check updates on server no-such-#{SecureRandom.hex(4)}")
        assert_equal "needs_input", missing.fetch("status")
      end
      get dashboard_cloud_fleet_path
      assert_response :ok
      assert_select "a[href=?]", setup_dashboard_cloud_fleet_path
      assert_select "#cloud-checks select option[value=?]", node.id.to_s
      assert_no_difference "ItDeviceMaintenanceAction.count" do
        assert_difference "GatekeeperOperation.count", 1 do
          post prepare_dashboard_cloud_action_path, params: {node_id: node.id, action_code: "patch-check", request_key: SecureRandom.uuid}
          assert_response :see_other
        end
        assert_no_difference "GatekeeperOperation.count" do
          post prepare_dashboard_cloud_action_path, params: {node_id: node.id, action_code: "restart", request_key: SecureRandom.uuid}
          assert_response :see_other
        end
      end
      prepared = nil
      assert_no_difference "ItDeviceMaintenanceAction.count" do
        assert_difference "GatekeeperOperation.count", 1 do
          prepared = ask_brain("Check inventory on server #{node.name}").fetch("brain_result")
        end
      end
      assert_equal "awaiting_owner_approval", prepared.fetch("state")
      operation = GatekeeperOperation.find(prepared.fetch("operation_id"))
      assert_difference "ItDeviceMaintenanceAction.count", 1 do
        post confirm_dashboard_cloud_action_path(operation), params: {confirmation: "inventory #{node.name}"}
        assert_response :redirect
      end
      assert_equal "agent_check_approved", operation.reload.result.fetch("state")
      assert_no_difference "ItDeviceMaintenanceAction.count" do
        post confirm_dashboard_cloud_action_path(operation), params: {confirmation: "inventory #{node.name}"}
      end
      device.update!(last_seen_at: 20.minutes.ago)
      result = ask_brain("Review Lightek cloud fleet node ##{node.id}").fetch("brain_result")
      assert_equal "stale_or_offline", result.dig("nodes", 0, "telemetry", "status")
      assert_nil result.dig("nodes", 0, "telemetry", "metrics")
    end
    @actor.sessions.update_all(mfa_verified_at: 13.hours.ago)
    get dashboard_cloud_fleet_path
    refute response.successful?
  end

  test "native maintenance review separates receipt freshness from patch and recovery readiness" do
    sign_in_with_password(self, @actor, password: @password)
    post register_dashboard_cloud_fleet_path, params: {name: "maintenance-#{SecureRandom.hex(4)}", address: "192.168.250.50"}
    assert_response :created
    node = GatekeeperNode.find_by!(ip_address: "192.168.250.50")
    device = node.cloud_device
    device.update!(status: "active", enrolled_at: 3.days.ago, last_seen_at: Time.current)
    ItServices::DeviceTelemetry.record!(device: device, payload: {"cpu_percent" => 5, "memory_percent" => 22})
    Llm::Client.stub(:chat, ->(*) { flunk "Maintenance review must not call Ollama" }) do
      prompt = "Prepare Lightek fleet maintenance plan for node ##{node.id}"
      assert_equal "patch_evidence_missing", ask_brain(prompt).dig("brain_result", "findings", 0, "assessment")
      receipt = ItServices::EndpointMaintenance.approve!(device: device, actor: @actor, code: "check_patch_status")
      assert_equal "patch_evidence_awaiting_report", ask_brain(prompt).dig("brain_result", "findings", 0, "assessment")
      ItServices::EndpointMaintenance.report!(device: device, action_id: receipt.id, nonce: receipt.request_nonce,
        result: {"status" => "warning", "observation" => "Synthetic cached catalog", "available_update_count" => 27})
      assert_no_difference ["GatekeeperOperation.count", "ItDeviceMaintenanceAction.count", "DymondBank::Transaction.count"] do
        reply = ask_brain(prompt)
        assert_equal "native", reply.fetch("provider")
        result = reply.fetch("brain_result")
        row = result.fetch("findings").first
        assert_equal "updates_reported", row.fetch("assessment")
        assert_equal 27, row.dig("patch_evidence", "available_update_count")
        assert_equal receipt.id, row.dig("patch_evidence", "receipt_id")
        assert_equal "missing", row.dig("recovery_sample_evidence", "state")
        refute result.fetch("security_advisories_verified")
        refute result.fetch("rollout_ready")
        refute result.fetch("approvals_created")
        refute_includes result.to_json, receipt.request_nonce
        get dashboard_cloud_fleet_path
        assert_response :ok
        response_body = self.response.body
        assert_includes response_body, "Maintenance evidence"
        assert_includes response_body, "27 catalog updates"
      end
      receipt.update_columns(created_at: 26.hours.ago, reported_at: 25.hours.ago)
      stale = ask_brain(prompt).fetch("brain_result").fetch("findings").first
      assert_equal "patch_evidence_stale_report", stale.fetch("assessment")
      assert_nil stale.dig("patch_evidence", "available_update_count")
      device.update!(last_seen_at: 20.minutes.ago)
      assert_equal "monitoring_unavailable", ask_brain(prompt).dig("brain_result", "findings", 0, "assessment")
    end
    @actor.sessions.update_all(mfa_verified_at: 13.hours.ago)
    post "/dashboard/nevaeh/ask", params: {q: "Prepare Lightek fleet maintenance plan", request_key: SecureRandom.uuid,
      agent: "nevaeh", mode: "converse", page_context: {path: "/dashboard"}}, as: :json
    refute response.successful?
  end

  test "guided server setup shares the native catalog and approval boundary" do
    sign_in_with_password(self, @actor, password: @password)
    provider = ComputeProvider.find_or_initialize_by(slug: "linode")
    provider.update!(name: "Synthetic Linode", adapter_type: "builtin", adapter_class: nil, status: "active",
      health_status: "healthy", credential_secret_slug: "synthetic-compute", capabilities: {"provision_node" => true})
    catalog = {"regions" => [{"id" => "us-test", "status" => "ok"}],
      "images" => [{"id" => "linode/ubuntu24.04", "status" => "available"}],
      "plans" => [{"id" => "g6-standard-1", "monthly_cents" => 500}]}
    fields = {label: "guided-#{SecureRandom.hex(4)}", region: "us-test", image: "linode/ubuntu24.04",
      plan: "g6-standard-1", budget_usd: "6.00", request_key: SecureRandom.uuid}
    Llm::Client.stub(:chat, ->(*) { flunk "The guided setup must not call Ollama" }) do
      Gatekeeper::Compute::LinodeCatalogService.stub(:call, ->(**) { catalog }) do
        Gatekeeper::Compute::ProvisioningExecutionService.stub(:call, ->(**) { flunk "No allocation before approval" }) do
          assert_no_difference ["ProvisioningRequest.count", "GatekeeperNode.count"] do
            reply = ask_brain("I want to create a server")
            assert_equal "native", reply.fetch("provider")
            assert_equal "cloud_setup_guide", reply.fetch("status")
            assert_equal setup_dashboard_cloud_fleet_path, reply.dig("brain_result", "review_path")
            get setup_dashboard_cloud_fleet_path
            assert_response :ok
            assert_select "select[name=region] option[value=us-test]"
            assert_select "select[name=plan] option[value=g6-standard-1]"
            post prepare_dashboard_cloud_server_path, params: fields.merge(budget_usd: "4.00")
            assert_response :unprocessable_entity
            assert_select "input[name=label][value=?]", fields.fetch(:label)
          end
          assert_no_difference "GatekeeperNode.count" do
            assert_difference "ProvisioningRequest.count", 1 do
              post prepare_dashboard_cloud_server_path, params: fields
              assert_response :see_other
            end
            request = ProvisioningRequest.find_by!(node_label: fields.fetch(:label))
            assert_redirected_to dashboard_provisioning_request_path(request)
            assert_equal "pending", request.approval_status
            assert_equal 500, request.estimated_monthly_cost_cents
            tracked = ask_brain("Track server setup for #{request.node_label}")
            assert_equal request.id, tracked.dig("brain_result", "provisioning_request_id")
            assert_equal dashboard_provisioning_request_path(request), tracked.dig("brain_result", "review_path")
            assert_equal dashboard_cloud_fleet_path(anchor: "cloud-provisioning-requests"), ask_brain("Track server setup requests").dig("brain_result", "review_path")
            assert_no_difference "ProvisioningRequest.count" do
              post prepare_dashboard_cloud_server_path, params: fields
              assert_redirected_to dashboard_provisioning_request_path(request)
            end
            get dashboard_cloud_fleet_path
            assert_response :ok
            assert_select "#cloud-provisioning-requests a[href=?]", dashboard_provisioning_request_path(request)
            request.update!(metadata: request.metadata.deep_merge(Gatekeeper::CloudProvisioning::KEY => {"quoted_at" => 16.minutes.ago.iso8601}))
            get dashboard_provisioning_request_path(request)
            assert_response :ok
            assert_includes response.body, "This quote expired"
            assert_select "form[action=?]", approve_and_provision_dashboard_provisioning_request_path(request), count: 0
            post reject_dashboard_provisioning_request_path(request)
            assert_redirected_to dashboard_provisioning_request_path(request)
            assert_equal "cancelled", request.reload.execution_status
            assert_difference "ProvisioningRequest.count", 1 do
              post prepare_dashboard_cloud_server_path, params: fields.merge(request_key: SecureRandom.uuid)
              assert_response :see_other
            end
            renewed = ask_brain("Track server setup for #{request.node_label}").fetch("brain_result")
            refute_equal request.id, renewed.fetch("provisioning_request_id")
          end
        end
      end
    end
  end

  test "native server provisioning requires a reviewed catalog and exact owner confirmation" do
    sign_in_with_password(self, @actor, password: @password)
    provider = ComputeProvider.find_or_initialize_by(slug: "linode")
    provider.update!(name: "Synthetic Linode", adapter_type: "builtin", adapter_class: nil, status: "active",
      health_status: "healthy", credential_secret_slug: "synthetic-compute", capabilities: {"provision_node" => true})
    catalog = {"regions" => [{"id" => "us-test", "status" => "ok"}],
      "images" => [{"id" => "linode/ubuntu24.04", "status" => "available"}],
      "plans" => [{"id" => "g6-standard-1", "monthly_cents" => 500}]}
    label = "lab-#{SecureRandom.hex(4)}"
    command = "Spin up server #{label} on linode region us-test plan g6-standard-1 image linode/ubuntu24.04 budget 600 cents"
    current_catalog = catalog
    Llm::Client.stub(:chat, ->(*) { flunk "Provisioning must not call Ollama" }) do
      Gatekeeper::Compute::LinodeCatalogService.stub(:call, ->(**) { current_catalog }) do
        Gatekeeper::Compute::ProvisioningExecutionService.stub(:call, ->(**) { flunk "No allocation without confirmation" }) do
          assert_no_difference "GatekeeperNode.count" do
            result = ask_brain(command).fetch("brain_result")
            assert_equal "pending", result.fetch("approval_status")
            assert_equal 500, result.fetch("estimated_monthly_cost_cents")
            request = ProvisioningRequest.find(result.fetch("provisioning_request_id"))
            assert_equal dashboard_provisioning_request_path(request), result.fetch("review_path")
            post approve_and_provision_dashboard_provisioning_request_path(request), params: {confirmation: "wrong"}
            assert_response :redirect
            assert_equal "pending", request.reload.approval_status
            post approve_dashboard_provisioning_request_path(request)
            assert_response :redirect
            assert_equal "pending", request.reload.approval_status
            current_catalog = catalog.merge("plans" => [{"id" => "g6-standard-1", "monthly_cents" => 550}])
            post approve_and_provision_dashboard_provisioning_request_path(request), params: {confirmation: label}
            assert_response :redirect
            assert_equal "pending", request.reload.approval_status
            current_catalog = catalog
          end
        end
        request = ProvisioningRequest.find_by!(node_label: label)
        calls = 0
        fake = ->(**args) { calls += 1; assert_equal @actor, args.fetch(:native_actor); Struct.new(:id).new(123) }
        Gatekeeper::Compute::ProvisioningExecutionService.stub(:call, fake) do
          2.times { post approve_and_provision_dashboard_provisioning_request_path(request), params: {confirmation: label} }
        end
        assert_equal 1, calls
        assert_equal "approved", request.reload.approval_status
      end
    end
  end

  test "native first boot exchanges a single use token only for the scoped allocated instance" do
    sign_in_with_password(self, @actor, password: @password)
    provider = ComputeProvider.find_or_initialize_by(slug: "linode")
    provider.update!(name: "Synthetic Linode", adapter_type: "builtin", adapter_class: nil, status: "active",
      health_status: "healthy", credential_secret_slug: "synthetic-compute", capabilities: {"provision_node" => true})
    config = {"endpoint" => "https://dev.example.test/gatekeeper/device",
      "package" => "https://dev.example.test/agent.deb", "sha256" => "a" * 64}
    catalog = {"regions" => [{"id" => "us-test", "status" => "ok", "capabilities" => ["Metadata"]}],
      "images" => [{"id" => "linode/ubuntu24.04", "status" => "available", "capabilities" => ["cloud-init"]}],
      "plans" => [{"id" => "g6-standard-1", "monthly_cents" => 500}]}
    label = "bootstrap-#{SecureRandom.hex(4)}"
    command = "Spin up server #{label} on linode region us-test plan g6-standard-1 image linode/ubuntu24.04 budget 600 cents and enroll"
    GatekeeperNode.create!(name: "control-#{SecureRandom.hex(4)}", ip_address: "192.0.2.1",
      ssh_user: "root", ssh_port: 22, owner: @actor, purpose: "test", status: "healthy")
    # No provider network or Vault write: only these two external boundaries
    # are replaced. Exercise the real approval, allocation and HTTP endpoints.
    adapter = Object.new
    adapter.define_singleton_method(:nodes) { [] }
    captured = []
    test_context = self
    adapter.define_singleton_method(:provision_node) do |**opts|
      captured << opts
      cloud = YAML.safe_load(Base64.strict_decode64(opts.dig(:metadata, :user_data)))
      payload = JSON.parse(cloud.fetch("write_files").first.fetch("content"))
      test_context.assert_raises(Gatekeeper::CloudBootstrap::Pending) do
        Gatekeeper::CloudBootstrap.exchange!(request_id: payload.fetch("request_id"),
          token: payload.fetch("bootstrap_token"), remote_ip: "192.0.2.50")
      end
      {"id" => "987654", "label" => label, "ipv4" => ["192.0.2.50"], "status" => "running",
        "region" => "us-test", "type" => "g6-standard-1"}
    end
    fake_credential = ->(**) { Gatekeeper::Compute::NodeCredentialService::Result.new("fixture-root", +"fixture-password") }
    Gatekeeper::CloudBootstrap.stub(:configuration!, config) do
      Gatekeeper::Compute::LinodeCatalogService.stub(:call, catalog) do
        Llm::Client.stub(:chat, ->(*) { flunk "Bootstrap must be native" }) do
          Gatekeeper::Compute::Registry.stub(:build, adapter) do
            Gatekeeper::Compute::NodeCredentialService.stub(:create!, fake_credential) do
              result = ask_brain(command).fetch("brain_result")
              refute result.fetch("agent_enrollment_verified")
              request = ProvisioningRequest.find(result.fetch("provisioning_request_id"))
              assert_equal "awaiting_allocation", result.fetch("enrollment_status")
              assert_empty captured
              assert_difference "GatekeeperNode.count", 1 do
                post approve_and_provision_dashboard_provisioning_request_path(request), params: {confirmation: label}
                assert_response :redirect
              end
              assert_equal "succeeded", request.reload.execution_status
              node = request.gatekeeper_node
              assert_equal @actor, node.owner
              assert_equal "987654", node.provider_resource_id
              assert_equal "succeeded", request.gatekeeper_operation.status
              post approve_and_provision_dashboard_provisioning_request_path(request), params: {confirmation: label}
              assert_equal 1, captured.size
              cloud = YAML.safe_load(Base64.strict_decode64(captured.first.dig(:metadata, :user_data)))
              payload = JSON.parse(cloud.fetch("write_files").first.fetch("content"))
              token = payload.fetch("bootstrap_token")
              refute_includes request.reload.metadata.to_json, token
              refute_includes request.gatekeeper_operation.attributes.to_json, token

              guest = open_session
              guest.host! @site.host
              guest.https!
              exchange = ->(address) do
                guest.post "/gatekeeper/cloud-bootstrap", params: {request_id: request.id},
                  headers: {"Authorization" => "Bearer #{token}"}, env: {"REMOTE_ADDR" => address}, as: :json
              end
              assert_no_difference "NetworkManagedDevice.count" do
                exchange.call("192.0.2.51")
                assert_equal 401, guest.response.status
              end
              # Recovery does not allocate another node and does not issue a durable
              # device credential until the same source-bound guest exchanges it.
              assert_equal false, ask_brain("Repair enrollment for #{label}").dig("brain_result", "enrollment_repair_available")
              post renew_enrollment_dashboard_provisioning_request_path(request), params: {confirmation: label}
              assert_response :see_other
              request.update!(metadata: request.metadata.deep_merge(Gatekeeper::CloudBootstrap::KEY => {"expires_at" => 1.minute.ago.iso8601}))
              reply = ask_brain("Repair enrollment for #{label}")
              assert_equal true, reply.dig("brain_result", "enrollment_repair_available")
              assert_equal dashboard_provisioning_request_path(request), reply.dig("brain_result", "review_path")
              get dashboard_provisioning_request_path(request)
              assert_select "#enrollment-repair form[action=?]", renew_enrollment_dashboard_provisioning_request_path(request)
              post renew_enrollment_dashboard_provisioning_request_path(request), params: {confirmation: "wrong"}
              assert_response :see_other
              original_token = token
              assert_no_difference ["ProvisioningRequest.count", "GatekeeperNode.count", "NetworkManagedDevice.count"] do
                assert_difference "GatekeeperOperation.where(capability: 'cloud_bootstrap_renewal').count", 1 do
                  post renew_enrollment_dashboard_provisioning_request_path(request), params: {confirmation: label}
                  assert_response :ok
                  assert_includes response.headers.fetch("Cache-Control"), "no-store"
                  renewed = JSON.parse(response.body)
                  token = renewed.fetch("bootstrap_token")
                  assert_equal request.id, renewed.fetch("request_id")
                  assert_equal config, renewed.except("request_id", "bootstrap_token")
                end
              end
              refute_equal original_token, token
              refute_includes request.reload.metadata.to_json, token
              refute_includes GatekeeperOperation.where(capability: "cloud_bootstrap_renewal").last.attributes.to_json, token
              post renew_enrollment_dashboard_provisioning_request_path(request), params: {confirmation: label}
              assert_response :see_other
              guest.post "/gatekeeper/cloud-bootstrap", params: {request_id: request.id},
                headers: {"Authorization" => "Bearer #{original_token}"}, env: {"REMOTE_ADDR" => "192.0.2.50"}, as: :json
              assert_equal 401, guest.response.status
              assert_no_difference "NetworkManagedDevice.count" do
                exchange.call("192.0.2.51")
                assert_equal 401, guest.response.status
              end
              assert_equal 1, captured.size
              assert_difference "NetworkManagedDevice.count", 1 do
                exchange.call("192.0.2.50")
                assert_equal 201, guest.response.status
              end
              returned = guest.response.parsed_body
              assert_equal "no-store", guest.response.headers["Cache-Control"]
              assert node.reload.cloud_device.authenticate_enrollment_token?(returned.fetch("token"))
              refute_includes request.reload.metadata.to_json, returned.fetch("token")
              refute_equal returned.fetch("token"), token
              exchange.call("192.0.2.50")
              assert_equal 401, guest.response.status
              assert_equal "credentials_issued_awaiting_fresh_telemetry", Gatekeeper::CloudBootstrap.status(request.reload)
              %w[device_enroll device_heartbeat].each do |action|
                attributes = {method_type: action, identifier: returned.fetch("identifier")}
                attributes[:health_telemetry] = {cpu_percent: 1, memory_percent: 20} if action == "device_heartbeat"
                guest.post "/gatekeeper/device", params: attributes,
                  headers: {"Authorization" => "Bearer #{returned.fetch('token')}"}, as: :json
                assert_equal 200, guest.response.status
              end
              result = ask_brain("Review server provisioning ##{request.id}").fetch("brain_result")
              assert_equal "verified", result.fetch("enrollment_status")
              assert result.fetch("agent_enrollment_verified")
              assert_equal false, result.fetch("enrollment_repair_available")
              post renew_enrollment_dashboard_provisioning_request_path(request), params: {confirmation: label}
              assert_response :see_other
              assert node.reload.cloud_device.authenticate_enrollment_token?(returned.fetch("token"))
            end
          end
        end
      end
    end
  end

  test "LTI mission prepares actual source artifacts without promoting code or claiming sandbox execution" do
    sign_in_with_password(self, @actor, password: @password)
    assert_no_difference ["DymondBank::Transaction.count", "NevaehOsAction.count"] do
      result = ask_brain("Prepare LTI Mission 001 experiment").fetch("brain_result")
      assert_equal "candidate_prepared", result.fetch("status")
      refute result.fetch("repository_changed")
      refute result.fetch("mission_001_completed")
      session = @actor.coding_sessions.find(result.fetch("coding_session_id"))
      assert_equal dashboard_nevaeh_coding_session_path(session), result.fetch("experiment_path")
      message = session.coding_messages.find(result.fetch("message_id"))
      source = Rails.root.join(NevaehOs::BrainMission::SOURCE).read
      assert_equal Digest::SHA256.hexdigest(source), result.fetch("baseline_sha256")
      assert_includes message.code_artifacts.first.fetch("code"), "kilowatt[- ]hours?"
      assert_equal "mission_001_check.rb", message.code_artifacts.last.fetch("filename")
      # CI executes this reviewed, fixed-source harness in a separate Ruby
      # process; this is not the user's sandbox receipt or promotion evidence.
      stdout, stderr, process = Open3.capture3(RbConfig.ruby, "-e", message.code_artifacts.last.fetch("code"))
      assert process.success?, stderr
      assert_equal({"baseline_rejected" => true, "candidate_checks" => 8, "passed" => true}, JSON.parse(stdout))
      assert_equal source, Rails.root.join(NevaehOs::BrainMission::SOURCE).read
      review = ask_brain("Review LTI Mission 001 experiment ##{session.id}").fetch("brain_result")
      assert_equal "awaiting_sandbox", review.fetch("status")
      assert_equal dashboard_nevaeh_coding_session_path(session), review.fetch("experiment_path")
      refute review.fetch("approved")
    end
  end

  test "brain chat cannot query a private LI client from another owner" do
    sign_in_with_password(self, @actor, password: @password)
    foreign = User.create!(role: "super_admin", first_name: "Other", last_name: "Owner",
      email_address: "foreign-#{SecureRandom.hex(8)}@example.test", password: @password)
    client_key = SecureRandom.uuid
    # Only the ownership query is reached; no private material is opened.
    NevaehKnowledge::Client.create!(user_id: foreign.id, client_key: client_key,
      network_key: SecureRandom.uuid, central_public_key: "unused", private_box: {})
    problem = { "goal" => {"concept" => "area"}, "givens" => [
      {"concept" => "width", "value" => "2"}, {"concept" => "length", "value" => "3"}] }
    post "/dashboard/nevaeh/ask", params: {q: "/brain li #{JSON.generate(client_key: client_key, problem: problem)}",
      request_key: SecureRandom.uuid, mode: "converse", page_context: {path: "/dashboard"}}, as: :json
    assert_response :not_found
  end

  private

  def ask_brain(prompt)
    post "/dashboard/nevaeh/ask", params: {q: prompt, request_key: SecureRandom.uuid,
      agent: "nevaeh", mode: "converse", page_context: {path: "/dashboard"}}, as: :json
    assert_response :ok
    response.parsed_body
  end

end

