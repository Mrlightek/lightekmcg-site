# frozen_string_literal: true

require "json"
require_relative "../bin/nerd_gang_entrypoint"

persisted_store = { members: [], chapters: [], knowledge: [], solutions: [] }
persistence_hook = lambda do |evt, payload|
  case evt
  when :member_registered
    persisted_store[:members] << payload
  when :chapter_created
    persisted_store[:chapters] << payload
  when :knowledge_persisted
    persisted_store[:knowledge] << payload[:knowledge] if payload[:knowledge]
    persisted_store[:solutions] << payload[:solution] if payload[:solution]
  end
end

stack = NerdGangDigital.build(
  persistence_hook: persistence_hook,
  persistence_load_hook: -> { persisted_store }
)
mem = stack[:membership]
org = stack[:organization]
ci = stack[:collective_intelligence]
missions = stack[:missions]

owner = "owner_lightek_ops"
s1_sig = NerdGang::MembershipRegistry.sign_server_identity(member_id: "srv_alpha", owner_id: owner, crypto_identity_key: "key_alpha")
s2_sig = NerdGang::MembershipRegistry.sign_server_identity(member_id: "srv_beta", owner_id: owner, crypto_identity_key: "key_beta")
s3_sig = NerdGang::MembershipRegistry.sign_server_identity(member_id: "srv_gamma", owner_id: owner, crypto_identity_key: "key_gamma")

mem.register_member(
  member_id: "srv_alpha",
  name: "Lightek Node Alpha (2013 MacBook Pro)",
  entity_kind: :server_instance,
  chapter_id: "ch_bootstrap",
  specialties: [:symbolic_reasoning],
  skills: { symbolic_reasoning: 4 },
  voluntary_consent: true,
  ethical_pledge_accepted: true,
  crypto_identity_key: "key_alpha",
  crypto_signature: s1_sig,
  owner_id: owner,
  authorization_boundary: { allowed_chapters: ["ch_bootstrap", "ch_compute_mesh", "ch_hybrid"], can_create_chapters: true },
  hardware_resources: { cpu_cores: 4, architecture: :x86_64, memory_mb: 8192, storage_gb: 256, network_mbps: 500 }
)
mem.register_member(
  member_id: "srv_beta",
  name: "Lightek Node Beta",
  entity_kind: :server_instance,
  chapter_id: "ch_bootstrap",
  specialties: [:numerical_simulation],
  skills: { numerical_simulation: 4 },
  voluntary_consent: true,
  ethical_pledge_accepted: true,
  crypto_identity_key: "key_beta",
  crypto_signature: s2_sig,
  owner_id: owner,
  authorization_boundary: { allowed_chapters: ["ch_bootstrap", "ch_compute_mesh", "ch_hybrid"] },
  hardware_resources: { cpu_cores: 8, architecture: :x86_64, memory_mb: 16384, storage_gb: 512, network_mbps: 1000 }
)
mem.register_member(
  member_id: "srv_gamma",
  name: "Lightek Node Gamma",
  entity_kind: :server_instance,
  chapter_id: "ch_bootstrap",
  specialties: [:verification_audit],
  skills: { verification_audit: 4 },
  voluntary_consent: true,
  ethical_pledge_accepted: true,
  crypto_identity_key: "key_gamma",
  crypto_signature: s3_sig,
  owner_id: owner,
  authorization_boundary: { allowed_chapters: ["ch_bootstrap", "ch_compute_mesh", "ch_hybrid"] },
  hardware_resources: { cpu_cores: 6, architecture: :x86_64, memory_mb: 8192, storage_gb: 256, network_mbps: 1000 }
)

# Demo 1 & 2: Three authenticated server instances establish a chapter & contribute distinct specialties
ch_mesh = org.create_chapter(
  chapter_id: "ch_compute_mesh",
  name: "Distributed Compute Mesh Chapter",
  region: "Global",
  chapter_mode: :machine_only,
  proposed_by_member_id: "srv_alpha",
  approved_by_owner: true
)
org.join_chapter(chapter_id: "ch_compute_mesh", member_id: "srv_alpha")
org.join_chapter(chapter_id: "ch_compute_mesh", member_id: "srv_beta")
org.join_chapter(chapter_id: "ch_compute_mesh", member_id: "srv_gamma")

# Demo 3: Chapter completes distributed objective
m1 = missions.create_mission(
  mission_id: "m_dist_1",
  title: "Thermal Envelope Parameter Sweep",
  category: :scientific_research,
  chapters_involved: ["ch_compute_mesh"],
  tasks: [
    { task_id: "t1", description: "Symbolic constraint derivation", required_skills: [:symbolic_reasoning] },
    { task_id: "t2", description: "Numerical grid evaluation", required_skills: [:numerical_simulation] },
    { task_id: "t3", description: "Independent invariant verification", required_skills: [:verification_audit] }
  ]
)
missions.volunteer_for_task(mission_id: "m_dist_1", task_id: "t1", member_id: "srv_alpha", voluntary_consent: true)
missions.volunteer_for_task(mission_id: "m_dist_1", task_id: "t2", member_id: "srv_beta", voluntary_consent: true)
missions.volunteer_for_task(mission_id: "m_dist_1", task_id: "t3", member_id: "srv_gamma", voluntary_consent: true)
missions.complete_task(mission_id: "m_dist_1", task_id: "t1", deliverable_summary: "Constraints verified")
missions.complete_task(mission_id: "m_dist_1", task_id: "t2", deliverable_summary: "Sweep completed")
missions.complete_task(mission_id: "m_dist_1", task_id: "t3", deliverable_summary: "Invariant check passed")
missions.finalize_mission(
  mission_id: "m_dist_1",
  measured_outcomes: { tasks_completed: 3, verified: true },
  knowledge_summary: "Thermal envelope verified lookup table",
  lead_contributor_id: "srv_alpha",
  solution_key: "thermal_sweep_v1",
  solution_data: { optimal_airflow_factor: 1.35 }
)

# Demo 4: Subsequent objective reuses knowledge from first
m2 = missions.create_mission(
  mission_id: "m_dist_2",
  title: "Follow-up Enclosure Sizing",
  category: :scientific_research,
  chapters_involved: ["ch_compute_mesh"],
  reusable_solution_key: "thermal_sweep_v1",
  tasks: [{ task_id: "t2_1", description: "Apply validated thermal envelope", required_skills: [:symbolic_reasoning] }]
)

# Demo 5: Server becomes unavailable and another authorized member resumes unfinished work
org.establish_delegated_role(unit_id: "ch_compute_mesh", member_id: "srv_beta", role_title: "mesh_coordinator", scope: :workload_routing, approved_by_owner_or_governance: true)
m3 = missions.create_mission(
  mission_id: "m_dist_3",
  title: "Resilient Batch Job",
  category: :scientific_research,
  chapters_involved: ["ch_compute_mesh"],
  tasks: [{ task_id: "t3_1", description: "Compute telemetry digest", required_skills: [:numerical_simulation] }]
)
missions.volunteer_for_task(mission_id: "m_dist_3", task_id: "t3_1", member_id: "srv_beta", voluntary_consent: true)
mem.suspend_member!(member_id: "srv_beta", owner_or_governance_id: owner, reason: "node_maintenance_offline")
org.reassign_unavailable_instance_responsibilities(unavailable_member_id: "srv_beta", replacement_member_id: "srv_gamma", approved_by_owner_or_governance: true)
missions.reassign_unfinished_task(mission_id: "m_dist_3", task_id: "t3_1", new_member_id: "srv_gamma", reason: "srv_beta_offline")
missions.complete_task(mission_id: "m_dist_3", task_id: "t3_1", deliverable_summary: "Completed by srv_gamma after failover")
missions.finalize_mission(mission_id: "m_dist_3", measured_outcomes: { failover_recovered: true })

# Demo 6: Mixed human-machine chapter completes collaborative project
mem.register_member(
  member_id: "hum_elena",
  name: "Elena",
  entity_kind: :human,
  chapter_id: "ch_hybrid",
  specialties: [:product_architecture],
  skills: { product_architecture: 4 },
  voluntary_consent: true,
  ethical_pledge_accepted: true
)
org.create_chapter(chapter_id: "ch_hybrid", name: "Hybrid Engineering Chapter", region: "Global", chapter_mode: :mixed)
org.join_chapter(chapter_id: "ch_hybrid", member_id: "hum_elena")
org.join_chapter(chapter_id: "ch_hybrid", member_id: "srv_alpha")
m4 = missions.create_mission(
  mission_id: "m_hybrid_1",
  title: "Container Telemetry Dashboard",
  category: :software_development,
  chapters_involved: ["ch_hybrid"],
  tasks: [
    { task_id: "mh1", description: "UX & operator workflow design", required_skills: [:product_architecture] },
    { task_id: "mh2", description: "Automated invariant test suite", required_skills: [:symbolic_reasoning] }
  ]
)
missions.volunteer_for_task(mission_id: "m_hybrid_1", task_id: "mh1", member_id: "hum_elena", voluntary_consent: true)
missions.volunteer_for_task(mission_id: "m_hybrid_1", task_id: "mh2", member_id: "srv_alpha", voluntary_consent: true)
missions.complete_task(mission_id: "m_hybrid_1", task_id: "mh1", deliverable_summary: "Operator workflow approved")
missions.complete_task(mission_id: "m_hybrid_1", task_id: "mh2", deliverable_summary: "Invariant checks passing")
missions.finalize_mission(mission_id: "m_hybrid_1", measured_outcomes: { human_machine_collaboration: true })

# Demo 7: Unauthorized resource requests & privilege escalation rejected
unauthorized_chapter_blocked = false
begin
  org.create_chapter(chapter_id: "ch_unauth", name: "Rogue Chapter", region: "Global", chapter_mode: :machine_only, proposed_by_member_id: "srv_gamma", approved_by_owner: false)
rescue SecurityError
  unauthorized_chapter_blocked = true
end
escalation_allowed = mem.verify_server_authorization(member_id: "srv_alpha", action: :escalate_privileges)

# Demo 8: Survive process restart via persistence load hook
reloaded = NerdGangDigital.build(persistence_load_hook: -> { persisted_store })
reloaded[:collective_intelligence].restore_from_persistence!

puts JSON.pretty_generate({
  demo_1_2_chapter_and_specialties: { chapter_id: ch_mesh[:chapter_id], members: ch_mesh[:member_ids] },
  demo_3_completed_distributed_objective: m1[:status],
  demo_4_reused_solution_key: m2[:reused_from_solution_key],
  demo_5_failover_new_assignee: m3[:tasks].first[:assigned_member_id],
  demo_6_mixed_chapter_completed: m4[:status],
  demo_7_unauthorized_blocked_and_no_escalation: {
    unauthorized_chapter_blocked: unauthorized_chapter_blocked,
    escalation_allowed: escalation_allowed
  },
  demo_8_restarted_members_and_solutions: {
    restored_members_count: reloaded[:membership].members.length,
    restored_solutions_count: reloaded[:collective_intelligence].reusable_solutions.length
  }
})
