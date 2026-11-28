# MSP staging provisioning bootstrap

Deploy the bootstrap PR on the existing control plane using the normal Gatekeeper release process. It targets the current `develop`, adds no database migration, and can be deployed before the combined MSP release. It stores the staging request and approval in the existing provisioning and Vault records.

## Set up dedicated staging references

1. In [Employee → Users → New user](https://lightekmcg.com/employee/users/new), create or confirm an active synthetic Dashboard user with role **Client** and email `staging-msp@example.test`. Save its sign-in credential through the approved password manager. Use a scoped staging-only Linode token.
2. In **Dashboard → Vault**, create or confirm the following entries with environment `staging` and explicit consumer and purpose fields. The names in the left column are examples. Enter sensitive values through the authenticated Vault UI.

| Vault slug | Payload key | Allowed consumer | Purpose |
| --- | --- | --- | --- |
| `staging-compute` | `token` | `Gatekeeper::Compute::Providers::LinodeAdapter` | `compute_management` |
| `staging-msp-owner` | `owner_password` | `Gatekeeper::WebsiteDeployment` | `website_deploy` |

3. In [Compute Providers](https://lightekmcg.com/dashboard/infrastructure/providers), confirm the existing `linode` provider is active and healthy. The request uses its Linode adapter with the staging Vault entry selected on the form.
4. In **Dashboard → Network & Domains → Domains & DNS**, verify that the existing `lightekmcg.com` GoDaddy zone is listed. The preparation form uses the same managed DNS lookup as website provisioning. It binds `batch-d-msp-r1.staging.lightekmcg.com` to `batch-d-msp-r1.staging` in that zone without changing DNS.
## Prepare and approve

1. Sign in as an active super admin. Open **Infrastructure → Provisioning requests → Prepare provisioning request** or visit [Prepare provisioning request](https://lightekmcg.com/dashboard/infrastructure/provisioning/new).
2. Enter `batch-d-msp-r1.staging.lightekmcg.com`, monthly cap `2400` cents and lifetime `48` hours. Select the staging client and its staging Vault references, review the region and certificate contact, and click **Prepare for approval**. If staging setup is incomplete, the form links to the relevant screens. The form uses one `g6-standard-2` instance with Ubuntu 24.04 and reads the live regional quote. Published North America compute pricing is about $1.73 for 48 hours at $0.036/hour.
3. Review the request’s hostname, owner, price and expiry. Click **Approve** and confirm. The page shows **approved / ready** and the approval audit entry. Share **Request #…** from that screen.

Preparation reserves the hostname and checks the catalog without a DNS credential. DNS access belongs to the separately authorized deployment. Approval records the funding decision. A separate Release Assurance deployment authorization is required to allocate compute. Reject an expired unallocated request before reserving its label again.

## Hand off to Release Assurance

Use a scoped Release Assurance worker connected to the approved Gatekeeper records. It can share the existing control plane’s database and Vault while using its own execution configuration. The worker must support the request's managed zone and exact staging record, use the approved staging Vault reference, and have the staging network allowlist and runtime dependencies specified in the Release Assurance runbook.

Import the reviewed combined candidate in Release Assurance. Attach the approved request ID, exact hostname, a budget no higher than the approval and a lifetime within the existing expiry. **Approve staging deployment** binds the candidate revision and staging request, then queues the isolated installation. The existing control plane can prepare and approve before this worker is available.

## Run on an isolated installer and browser worker

A Gatekeeper operator can hand the install and Chromium work to a dedicated, healthy Gatekeeper node owned by the release operator. Gatekeeper continues to validate the existing request, run the provider and DNS operations, and store the deployment receipt and acceptance evidence. The worker receives the pinned source ref, the synthetic installation inputs, the staging host key, and a temporary installer key for that staging host. Its SSH command starts with a clean environment. The worker requires no PostgreSQL, Redis, or Vault connection.

1. Prepare the worker with Ruby 3.3.6, the candidate's locked gems, Git, Python 3, Node 22, and Playwright 1.62.1 with Chromium. Place Playwright under `/opt/lightek-release-worker/node_modules` and install Chromium as `lightek`. Install the reviewed handoff checkout at `/opt/lightek-release-worker`. Confirm the Gatekeeper operator process has the worker's independently verified SSH host key in its known hosts.
2. Use the current Dashboard to attach the approved provisioning request to the reviewed candidate. On the Gatekeeper control plane, use a reviewed checkout containing this handoff and the existing control-plane environment. Configure `LIGHTEK_RELEASE_ASSURANCE_RUNNER=1` and the approved `LIGHTEK_RELEASE_ASSURANCE_TEST_NETWORKS` for this operator process. Start the one-request handoff with the exact IDs and SHA from the Dashboard:

   ```sh
   bin/rails runner script/lightek/release_assurance_handoff.rb -- REQUEST_ID ENVIRONMENT_ID ACTOR_ID WORKER_NODE_ID SOURCE_SHA
   ```

3. Gatekeeper verifies the worker prerequisites before allocating compute. Review the resulting website verification receipt and acceptance checks in the Dashboard. The command can resume an approved environment or refresh a ready environment with the same worker binding. An interrupted deployment must be reconciled in Gatekeeper before a retry.

For routine queued operation, configure `LIGHTEK_RELEASE_ASSURANCE_WORKER_NODE_ID` on the Gatekeeper UI process before approving the environment and run the existing Release Assurance queue on the Gatekeeper control plane. The approved environment retains its worker identity for install and browser jobs. Preserve the existing production promotion settings and revision-bound approval checks.

If a staging installer fails **after** allocation, the operator can retry the same node by appending the latest failed website deployment operation ID and the existing provider resource ID to the handoff command. Gatekeeper checks the request's approval and expiry, the allocation receipt, the bound worker, and the exact existing DNS record before running the installer. The retry explicitly requires the allocated node. Worker failures list the installer phase in the operation receipt, with installer output and credentials kept out of the response.
