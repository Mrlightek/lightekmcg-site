# LCI offline procedural results

Schema SHA-256 `36ad58744da0724118f188a656304f5ba45d14ada490013901214323678e09cb`

Local fixture results from test/lci-procedures.py. See [scope and reproduction](lci-local.md).

| ID | Scenario | Result |
|---|---|---|
| T-SCOPE-001 | Active probe outside scope is blocked | Pass |
| T-SCOPE-002 | Active probe after window end is blocked | Pass |
| T-SCOPE-003 | Halt stops operations | Pass |
| T-AUTH-001 | Requester cannot approve own request | Pass |
| T-AUTH-002 | Irreversible action needs two approvers | Pass |
| T-AUTH-003 | Plan edit invalidates approval | Pass |
| T-AUTH-004 | Permissions do not imply one another | Pass |
| T-AUTH-005 | Key material is never readable | Pass |
| T-EPI-001 | Observed requires evidence | Pass |
| T-EPI-002 | Inferred requires derivation and confidence | Pass |
| T-EPI-003 | Inferred cannot jump to verified | Pass |
| T-EPI-004 | Stale evidence blocks action | Pass |
| T-EPI-005 | Numeric confidence requires calibration | Pass |
| T-EPI-006 | Weakest premise caps confidence | Pass |
| T-EPI-007 | Silent telemetry does not imply absence | Pass |
| T-EPI-008 | Duplicate evidence does not raise confidence | Pass |
| T-COR-001 | SBOM match yields inferred finding with uncertainty | Pass |
| T-COR-002 | Identity merge only on unique identifier | Pass |
| T-COR-003 | Exposure observed externally | Pass |
| T-PRI-001 | KEV on exposed critical asset is p0 candidate | Pass |
| T-PRI-002 | CVSS alone cannot set tier | Pass |
| T-PRI-003 | Override retained | Pass |
| T-PRF-001 | Workstation profile resolves | Pass |
| T-PRF-002 | Router profile applies only to routers | Pass |
| T-PRF-003 | Conflict resolves to stricter parameter | Pass |
| T-PRF-004 | Include cycle rejected | Pass |
| T-PRF-005 | Shared control reused | Pass |
| T-REM-001 | Plan without rollback rejected | Pass |
| T-REM-002 | Action without snapshot rejected | Pass |
| T-REM-003 | Preflight re-observes preconditions | Pass |
| T-REM-004 | Executor success is not verification | Pass |
| T-REM-005 | Independent verification produces verified | Pass |
| T-REM-006 | Failed verification triggers rollback evaluation | Pass |
| T-REM-007 | Automatic rollback limited to standard class | Pass |
| T-REM-008 | Regression reopens finding | Pass |
| T-REM-009 | Snapshot proven restorable | Pass |
| T-IOT-001 | Safety-impact device remediation class | Pass |
| T-IOT-002 | Staged rollout halts on failure | Pass |
| T-IOT-003 | Anti-rollback respected | Pass |
| T-CRY-001 | Certificate expiry assessed with automation | Pass |
| T-CRY-002 | Secret values never stored | Pass |
| T-IR-001 | Custody chain append-only | Pass |
| T-IR-002 | Containment needs approval | Pass |
| T-IR-003 | Timeline entries labelled | Pass |
| T-KNW-001 | Knowledge only from verified outcomes | Pass |
| T-KNW-002 | Sharing blocked until de-identified | Pass |
| T-KNW-003 | Central validation rejects bad contributions | Pass |
| T-KNW-004 | Contradiction contests entry | Pass |
| T-KNW-005 | Replay reproduces trace | Pass |
| T-AUD-001 | Hash chain detects tampering | Pass |
| T-IDE-001 | Completion data complete | Pass |
| T-IDE-002 | Feature discovery fires | Pass |
