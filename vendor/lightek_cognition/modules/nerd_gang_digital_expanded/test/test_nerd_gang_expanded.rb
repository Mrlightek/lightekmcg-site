# frozen_string_literal: true

require "minitest/autorun"
require_relative "../bin/nerd_gang_entrypoint"

class TestNerdGangDigitalExpanded < Minitest::Test
  def setup
    @stack = NerdGangDigital.build
    @mem = @stack[:membership]
    @org = @stack[:organization]
    @ci = @stack[:collective_intelligence]
    @missions = @stack[:missions]
    @nevaeh = @stack[:nevaeh]
    @owner = "owner_1"
  end

  def register_server(id, chapter_id: "ch_main", can_create: false, skills: { compute: 3 })
    key = "secret_#{id}"
    sig = NerdGang::MembershipRegistry.sign_server_identity(member_id: id, owner_id: @owner, crypto_identity_key: key)
    @mem.register_member(
      member_id: id,
      name: "Server #{id}",
      entity_kind: :server_instance,
      chapter_id: chapter_id,
      specialties: skills.keys,
      skills: skills,
      voluntary_consent: true,
      ethical_pledge_accepted: true,
      crypto_identity_key: key,
      crypto_signature: sig,
      owner_id: @owner,
      authorization_boundary: { allowed_chapters: [chapter_id, "ch_new"], can_create_chapters: can_create }
    )
  end

  def test_server_membership_merit_chapters_missions_governance_and_restart
    @org.create_chapter(chapter_id: "ch_main", name: "Main", region: "US", chapter_mode: :mixed)
    register_server("s1", can_create: true, skills: { math: 4 })
    register_server("s2", can_create: false, skills: { simulation: 4 })
    register_server("s3", can_create: false, skills: { audit: 4 })

    # Reject bad signature
    assert_raises(SecurityError) do
      @mem.register_member(
        member_id: "s_bad",
        name: "Bad",
        entity_kind: :server_instance,
        chapter_id: "ch_main",
        voluntary_consent: true,
        ethical_pledge_accepted: true,
        crypto_identity_key: "k",
        crypto_signature: "wrong_sig",
        owner_id: @owner
      )
    end

    # Merit advancement for resource-constrained server via accomplishments + accuracy + reliability + efficiency
    @mem.record_performance_metrics(member_id: "s1", accuracy: 0.99, reliability: 0.98, resource_efficiency: 0.95)
    @mem.record_verified_accomplishment(member_id: "s1", title: "Proof 1", domain: :scientific_research, verified_by: "reviewer", knowledge_id: "k1")
    @mem.record_verified_accomplishment(member_id: "s1", title: "Proof 2", domain: :scientific_research, verified_by: "reviewer", knowledge_id: "k2")
    promo = @mem.promote_by_merit!(member_id: "s1", target_role: :team_lead, approved_by_governance: true)
    assert_equal :team_lead, promo[:to_role]

    # Chapter creation & reuse
    @org.create_chapter(chapter_id: "ch_new", name: "New Mesh", region: "Global", chapter_mode: :machine_only, proposed_by_member_id: "s1", approved_by_owner: true)
    @org.join_chapter(chapter_id: "ch_new", member_id: "s1")
    @org.join_chapter(chapter_id: "ch_new", member_id: "s2")
    @org.join_chapter(chapter_id: "ch_new", member_id: "s3")

    m = @missions.create_mission(
      mission_id: "m1",
      title: "Distributed Task",
      category: :scientific_research,
      chapters_involved: ["ch_new"],
      tasks: [{ task_id: "t1", description: "Solve", required_skills: [:math] }]
    )
    @missions.volunteer_for_task(mission_id: "m1", task_id: "t1", member_id: "s1", voluntary_consent: true)
    @missions.complete_task(mission_id: "m1", task_id: "t1", deliverable_summary: "Solved")
    @missions.finalize_mission(
      mission_id: "m1",
      measured_outcomes: { ok: true },
      knowledge_summary: "Reusable solution",
      lead_contributor_id: "s1",
      solution_key: "sol_1",
      solution_data: { answer: 42 }
    )

    m_reuse = @missions.create_mission(
      mission_id: "m2",
      title: "Reuse Task",
      category: :scientific_research,
      chapters_involved: ["ch_new"],
      reusable_solution_key: "sol_1",
      tasks: [{ task_id: "t2", description: "Apply", required_skills: [:math] }]
    )
    assert_equal "sol_1", m_reuse[:reused_from_solution_key]
    assert_equal 1, @ci.avoided_computations

    # Owner governance controls
    @mem.revoke_permission!(member_id: "s2", permission: :execute_task, owner_id: @owner, reason: "policy_update")
    refute @mem.verify_server_authorization(member_id: "s2", action: :execute_task)
    term = @mem.terminate_workload!(member_id: "s2", workload_id: "w_99", owner_id: @owner, reason: "owner_stop")
    assert_equal "w_99", term[:workload_id]
    @mem.suspend_member!(member_id: "s2", owner_or_governance_id: @owner, reason: "suspended_for_audit")
    assert_equal :suspended, @mem.members["s2"][:status]
  end
end
