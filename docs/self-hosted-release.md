# Lightek self-hosted release

The public installer opens the existing hosted purchase flow or deploys the same Lightek customer image to a customer's server. Commerce remains in Dymond Bank. The downloadable license identifies a settled purchase, a hostname and one image digest.

## Operator setup

1. Publish a single-quantity digital product for the self-hosted release on the platform's own store. Set its price and license/support terms in Commerce. Use the existing verified Stripe callback and record the product ID for license issuance. This workflow issues licenses for one-time orders.
2. Build the amd64 customer image using the existing **Publish Customer Release** workflow and the `docker_compose` adapter. Keep the customer registry package private and use its immutable digest. Give the paid buyer package-read permission using their registry identity. Keep platform publishing credentials private.
3. Generate the release signer on the licensed distribution operator's host. Protect the private signing key outside the checkout. Put only its public key into `packages/lightek-installer/lib/lightek_installer/release-public-key.pem` before building the release gem. Verify its fingerprint against the operator key and test a license with the built gem before publication.

```sh
umask 077
openssl genpkey -algorithm ED25519 -out /secure/lightek-release-signing.pem
openssl pkey -in /secure/lightek-release-signing.pem -pubout \
  -out packages/lightek-installer/lib/lightek_installer/release-public-key.pem
(cd packages/lightek-installer && gem build lightek.gemspec)
```

After verifying the buyer's domain, issue the license from a full application checkout with authorized production database access. Supply the settled `ORDER_ID`, approved `LIGHTEK_SELF_HOST_PRODUCT_ID`, `LIGHTEK_SELF_HOST_DOMAIN`, digest-pinned `LIGHTEK_SELF_HOST_IMAGE`, protected `LIGHTEK_SELF_HOST_SIGNING_KEY_FILE`, and new `LIGHTEK_SELF_HOST_LICENSE_OUTPUT` path in the operator environment.

```sh
bin/rails lightek:self_host:issue_license
```

Deliver the signed file to the recorded buyer through an authenticated support channel. The buyer uses their own registry credentials and runs the installer. For refunds or support expiry, remove access to future downloads according to the sale terms. An existing installation runs from its local image. The license issuer and registry grant are operator steps in this implementation.

## Release acceptance and support

- From a clean server, install from the packaged gem with a paid pilot license, verify public HTTPS and MFA enrollment, and confirm the Rails and Sidekiq image digests match the release.
- Exercise CMS, Commerce, Studio and Nevaeh in the same Dashboard. Verify each external service purchased by the pilot using its real account configuration.
- Restart the stack and verify data and keys persist. Rehearse backup restoration using PostgreSQL, application storage and the protected installation directory before promising an update policy.
- Record the order ID, signed domain, release digest and observed results. Measure verified installs and paid orders independently of public gem downloads.

A release upgrade needs an approved replacement image and a backup/migration rehearsal. The installer currently pins the first digest for safe same-release retries. Use a separate test installation to qualify replacement releases.
