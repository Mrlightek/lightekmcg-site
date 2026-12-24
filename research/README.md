# Consolidated research and legacy PRs — December 24, 2026

These are historical, opt-in **research source snapshots**, not newly registered
executors, application routes, production providers, accepted voices, or
deployed cloud functionality. The native Studio and site use their existing
implementations outside this directory. Do not install, package, publish,
enable timers, dispatch, or deploy these snapshots by default. No external AI
fallback, LPI hardware change, new LOM schema or private character inputs.
Engineering fixture tests are not owner experience approval.

## Durable recovery

The original PR tips are preserved in the repository; each archival branch
was independently compared with the corresponding original commit and was
identical. Original branches were not deleted or rewritten.

| PR | Archive branch | Exact source commit | Reconciliation |
| --- | --- | --- | --- |
| #554 | archive/pr-554-20261224 | cd9db30a6ce357890d10f0476add34eb499be1e9 | Isolated LMMI 001.2 research, scripts, regression tests, and source dependencies. Current Studio voice/project APIs unchanged. |
| #553 | archive/pr-553-20261224 | cd710c25f8ffc8d938bac03fff187ba020114fda | Human freedom and Universal IDE standards, linked from current product documentation and AGENTS without removing existing rules. Old Ruby cognition changes not activated; require separate Rails compatibility review. |
| #552 | archive/pr-552-20261224 | fb4e0a455a2751cf2a7640de6f5b387e54f2fe51 | Already an ancestor of develop; redundant separate PR. |
| #548 | archive/pr-548-20261224 | e84e81f56d0da01bf4b87b2e85020e20b9186830 | Cloud Alpha 2 offline host, bootstrap, agent and patch-worker source/testing, original platform candidate docs. Older Rails authorization/routes, jobs and package deployment remain in archive, not active. |
| #525 | archive/pr-525-20261224 | fe3dd5dc19da21734c3df0e0db40e263a165d37d | Complete standalone Blender production workflow patch series, documentation and tests; no overwrite of current add-on. |
| #524 | archive/pr-524-20261224 | 1878aa4f0d04121b87069f92f62e1365e816f22b | Documentary planner, worker/workspace/audio/stage sources, catalog, original docs and tests; old API/bridge registration retained in source branch only. |
| #522 | archive/pr-522-20261224 | de5b88f575f9326f29f8fc1c3d3d54a50f2b0d32 | Three-way comparison found no remaining required change: current controller includes old readiness/upload plus newer page operations, source runtime equivalent, current routes retain both sets. Preserve current files. |
| #481 | archive/pr-481-20261224 | 64f5133aa283a6a4803e83e122070e16d9ea6ed2 | Port only setup-node v4 → v6 references in the 14 named workflows onto develop. Do not merge main history, revert workflow logic, or touch db/schema.rb. CI execution remains to be observed. |

## Offline regression instructions

Use a temporary directory for generated fixtures. Never supply real corpus,
private photos, cloud credentials, or live provider access to these tests.

- Blender: `python3 -B research/blender-legacy/verify_reference.py` (extracts
  only patch-introduced files, runs 14 workflow/art checks and 2 documentary
  planning tests; not a full Blender render). Actual Blender 3.6 add-on and
  Intel Big Sur acceptance remain unverified.
- Cloud: `(cd research/cloud-alpha2/packages/lightek-utm && python3 -B -m unittest test_host.py)`,
  `python3 -B research/cloud-alpha2/packages/lightek-linux/test-cloud-bootstrap.py`,
  `python3 -B research/cloud-alpha2/packages/lightek-linux/test-apt-worker.py`.
  Tests mock network, host and package operations. No real server or install.
- LMMI: run standalone `test/lmmi-mission-001-2*.py` and the JS tests from
  `research/lmmi-001.2/studio-desktop` with local NumPy/SciPy and Node;
  JS tests taking a model fixture path are invoked by their Python driver.
  These are synthetic or fixture tests; no human-quality voice, live training,
  product integration, or founder acceptance is implied.
- Current LII/LAI/LPI verification stays in `studio-desktop/tests`; the LAI
  fixture verifier requires the actual inherited address-space cap, e.g.
  `(ulimit -v 5242880; cd studio-desktop; OPENBLAS_NUM_THREADS=1 python3 -B -m unittest discover -s tests -p test_lai_fixture_quality.py)`.
  No live Mac provider proof was produced.

Where the source snapshots reference obsolete operations or release guides,
treat them as historical records, not instructions to activate functionality.
A subsequent capability migration must use current typed contracts, authority,
existing routes, existing hardware and local artifact receipt verification.
