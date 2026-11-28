# Install Lightek

Lightek is one business operating system for websites, commerce, Studio and Nevaeh. Run the installer with Ruby 3.3 or later.

## Managed hosting

Run `lightek managed` and follow the link to sign in and choose a Lightek-managed installation.

## Self-hosted edition

The commercial self-hosted edition installs the full Lightek customer release on your server. You'll need a signed license for your hostname, access to the Lightek customer image registry, an amd64 Linux host with Docker and Compose v2, and an HTTPS reverse proxy for your hostname.

```sh
lightek self-host install --license ./lightek-license.json \
  --directory ~/lightek-installation --owner-email owner@example.com
lightek self-host status --directory ~/lightek-installation
```

The installer prompts privately for the first administrator's password, prepares the database, and starts Rails and Sidekiq. Configure your proxy to forward HTTPS for the licensed hostname to `127.0.0.1:3000` (or the selected `--port`). Preserve the Host header and set `X-Forwarded-Proto: https`. Then sign in at `https://<licensed-hostname>/session/new` and set up MFA.

Retry with the same arguments after correcting an install failure. Back up the protected installation directory and the PostgreSQL and application storage volumes together. The directory contains keys used to recover encrypted data. Keep the original directory at the same path so later attempts use the original Compose project.

Configure mail, payment, telecom, Studio worker and managed infrastructure integrations in Lightek according to your account's service entitlements and provider requirements. If an integration requires environment variables, put them in a private `integrations.env` file in the installation directory and rerun the installer with the same arguments. The file applies to both Rails and Sidekiq. For support, include your order number, application release digest, and sanitized service status. Keep passwords, registry tokens and the installation JSON files private.
