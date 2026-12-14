# PR #529 CI readiness

The comparison ran the exact #528 base at `4732e639d04891961160242ebaa7dbb0dd7da85d` and the PR snapshot at `3ec2d1b9cb3f00453feafadf3e275b7374296a08` on GitHub Actions Ubuntu 24.04. Both jobs used Ruby 3.3.6, PostgreSQL 16, Redis 7, the same Gemfile and lockfile, the same migration and Rails commands, and the same seed for the general Rails suite. The comparison did not run the branch-only focused suite before either broad run. The system command used Rails-generated seeds, and the two runs reported the same 48 failing test names. [Matched CI comparison](https://github.com/Mrlightek/lightekmcg-site/actions/runs/49392352207)

| Revision | Rails tests | Rails assertions | Failures | Errors | Skips | System tests | System failures | System errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| #528 base | 1,083 | 4,148 | 140 | 40 | 7 | 48 | 12 | 36 |
| #529 before repairs | 1,099 | 4,727 | 133 | 47 | 7 | 48 | 12 | 36 |
| #529 after functional repairs | 1,099 | 4,889 | 126 | 36 | 7 | 48 | 12 | 35 |

The repaired revision passed all 24 focused Nevaeh and native CMS tests with 587 assertions and zero skips. Every remaining failing Rails or system test name appeared on the base. [Repair verification](https://github.com/Mrlightek/lightekmcg-site/actions/runs/49393944276)

## Shared causes

- **Authentication fixtures and old routes.** The base had 53 failures or errors showing the MFA enrollment redirect, 42 showing the sign-in redirect and seven showing missing route helpers. The earlier #529 work already recovered seven Design Studio cases by completing MFA. The marketplace test fixtures now use that same authenticated session helper and recover six more cases. The helper completes the real challenge with a disposable Vault key for the test account. Existing application MFA and authorization continue to apply.
- **Outdated test interfaces.** Three shipping fixtures omitted the order's `shipping_quote` accessor. The digital, managed-instance and physical shipping assertions now run with the actual order interface represented. Two messaging tests called removed private controller methods and now exercise the shared `NativeContracts` methods used by the current dispatcher, with the original expected event and action values.
- **Chrome session reset.** Capybara 3.40 sends `Storage.clearDataForOrigin` with a wildcard that Chrome 158 rejects. The test adapter now disposes of the browser profile when that exact reset fails. The wildcard error disappeared from all 48 cases and one old system test passed outright. The remaining 47 cases still fail on their original functional assertions, principally old page content and missing route helpers. [Upstream Capybara issue](https://github.com/teamcapybara/capybara/issues/2865)
- **Marketplace settlement isolation.** Seven settlement cases failed only on the original #529 comparison. The Rails test order exposed a SUSU test that stubbed a prepended public method. Restoring the alias could put the prepend body into the underlying implementation and recurse on later payment events. The stub now replaces and restores the underlying implementation, checks its restoration and preserves the routing and settlement assertions. All seven cases pass.
- **PostgreSQL query-plan fixture.** An intermediate native CI run chose the general user index for a tiny receipt fixture. The plan test now loads a realistic mix of pending and committed actions for the same tenant, updates planner statistics inside a rollback and keeps the original scoped-index and keyset checks. [Intermediate focused failure](https://github.com/Mrlightek/lightekmcg-site/actions/runs/49392882769/job/152021553123)

The remaining unrelated Rails cases include older controller and system scaffolds, release checks that expect isolated fixture databases, provisioning fixture interfaces, and older Nevaeh operator tests that do not complete sign-in or configure their capability fixtures.

## Static checks

Brakeman's wrapper requires the latest release. It rejected 8.0.5 on both revisions before scanning. With 8.1.1, the base and repaired PR each produce the same 46 warning fingerprints. The scanner still fails on those warnings. [Matched static checks](https://github.com/Mrlightek/lightekmcg-site/actions/runs/49394449331)

The original RuboCop comparison found 112,620 offenses on the base and 112,732 on #529. The repaired measurement was 112,554 before the final three branch-added style corrections in the objective prompt and receipt code. The matching report accounts for the line-number shifts in the two inherited alignment offenses. No lint or static-analysis gates were relaxed. [Original lint comparison](https://github.com/Mrlightek/lightekmcg-site/actions/runs/49392352207) · [Repaired lint comparison](https://github.com/Mrlightek/lightekmcg-site/actions/runs/49394449331)
