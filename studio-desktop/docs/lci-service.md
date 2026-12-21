# Local LCI reviews

Studio reads saved LOM records only. A Kaiso step such as
`let review = source.lciReview(capability: .riskPrioritize)` produces a plan.
Connect its output, save the composition, then reopen the saved revision in Studio.
Open the LCI reference panel and check the project ID, revision, settings and
permission. Preview never grants permission or runs a target operation.

## Local administrator

Use the same Studio database as the app (including LIGHTEK_OBJECT_DB if overridden).
From studio-desktop run the following with PROJECT set to the saved project ID.
Use private storage outside the repository. These examples use a temporary directory.

```sh
keys=$(mktemp -d)
python3 lci_service.py issue "$PROJECT" --actor analyst --permission lci.perm.governance.request_approval --permission lci.perm.risk.propose --output "$keys/analyst"
python3 lci_service.py issue "$PROJECT" --actor reviewer --permission lci.perm.governance.approve --output "$keys/reviewer"
```

Give each operator only their own credential. The analyst requests the review,
a separate reviewer checks the saved plan and approves its request ID, then the
analyst runs it once. Re-enter the credential each time. Credentials default to
15 minutes. Requests expire after 10 minutes. Recreate requests after edits.
Use separate grants for lci.perm.governance.audit_read and lci.perm.governance.halt.
Revoke with `python3 lci_service.py revoke "$PROJECT" --actor analyst`.
After investigating a halt, the local database administrator can run
`python3 lci_service.py resume "$PROJECT" --actor administrator`.

## Scope and tests

55 entries review stored evidence, some only summarizing metadata or coverage.
Two governance operations handle requests and journal verification. The other
18 entries remain unavailable. See lci_engines.UNAVAILABLE for the exact set.
Run `PYTHONPATH=. python3 test/lci-service.py` for isolated Studio HTTP and SQLite
checks. Smoke coverage does not establish the accuracy of every assessment.

The local database owner is trusted and can provision multiple actor names and
rewrite both the journal and its head. The digest chain detects inconsistent edits
only. Grants cover this review endpoint, not general project editing. Do not use
this as a production identity boundary. External identity enforcement, independently
protected audit storage and live execution are outside this implementation.
