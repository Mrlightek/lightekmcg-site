# Known Limitations (LTI)

1. **Simulated & In-Process Execution:** Network fault diagnostics, embedded diagnostics, capacity planning, and external intelligence integrations are modeled in-process via hooks; real hardware/network/cloud/database production state requires live hook bindings.
2. **Actual Executed Workloads Only:** Benchmark figures reflect actual executed workloads in this environment and are not extrapolated to larger scales or physical hardware power meters.
3. **No Autonomous Production Mutation:** LTI stages candidate patches for review and rejects unauthorized infrastructure or firmware actions; human/HQ approval and sandbox/CI gates remain mandatory before production rollout.
