# Architecture, routing and security (state: 28 December 2026)

"Reco" = my inference, not a sourced fact.

## Stack

### Takeaway
Reco: TypeScript control plane + PostgreSQL, and a small Go agent that alone touches Docker. An all-Go build is the alternative if one language matters more than UI speed.

### Cited Findings
- Dokploy: TypeScript, dockerode, Drizzle, better-auth, ssh2, node-pty — [package.json](https://github.com/Dokploy/dokploy/blob/canary/apps/dokploy/package.json). Coolify: PHP 8.4, Laravel 12, Livewire, Horizon — [composer.json](https://github.com/coollabsio/coolify/blob/v4.x/composer.json)
- Go gets the official [Engine client](https://github.com/moby/moby/tree/master/client) (v0.6.4) and the [Compose SDK](https://docs.docker.com/compose/compose-sdk/), which loads and validates Compose files.
- Versions:
  - [Node 26.15.1 LTS](https://nodejs.org/dist/index.json), [Go 1.27.5](https://go.dev/dl/), [PostgreSQL 19](https://www.postgresql.org/docs/current/)
  - [Docker 29.10.2](https://docs.docker.com/engine/release-notes/29/), [Compose 5.8.1](https://github.com/docker/compose/releases/latest)
  - [Fastify 5.12.10](https://www.npmjs.com/package/fastify), [dockerode 5.0.1](https://www.npmjs.com/package/dockerode), [Drizzle 0.45.4](https://github.com/drizzle-team/drizzle-orm/releases/latest) (pre-1.0), [Prisma 8.0.1](https://www.npmjs.com/package/prisma), [better-auth 1.7.32](https://www.npmjs.com/package/better-auth), [pg-boss 12.43.0](https://www.npmjs.com/package/pg-boss)

### Inferences
- Reco: Fastify, Drizzle, better-auth, pg-boss.

## Docker access for untrusted tenants

### Takeaway
Never give tenants a raw or proxied Docker API. Offer the same features as typed, tenant-scoped operations.

### Cited Findings
- Socket access equals root on the host; a read-only mount does not make the API read-only — [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Docker_Security_Cheat_Sheet.html). Docker: only trusted users should control the daemon — [Docker](https://docs.docker.com/engine/security/)
- AuthZ plugins were bypassable with requests over 1 MB (CVE-2026-34040, fixed in 29.3.1) — [Hacker News](https://thehackernews.com/2026/04/docker-cve-2026-34040-lets-attackers.html)
- Coolify, critical 9.9: Compose validation missed socket and host mounts, `privileged`, host namespaces and `secrets.file`, so any member could get host root. The fix restricted Compose to admins; the validator was unchanged — [advisory](https://github.com/coollabsio/coolify/security/advisories/GHSA-8g8g-9pv7-8jmg)
- Dokploy: a member key could read any container's logs because `containerId` was not checked against the service — [advisory](https://github.com/Dokploy/dokploy/security/advisories/GHSA-gw29-hh29-xhfr)
- Compose `provider` services can run a host binary or script — [Docker](https://docs.docker.com/compose/how-tos/provider-services/)
- userns-remap maps container root to an unprivileged UID and is best enabled on a new install — [Docker](https://docs.docker.com/engine/security/userns-remap/)
- gVisor is not absolute: a four-bug chain to host root was published in December 2026 — [Hacker News](https://thehackernews.com/2026/12/researchers-chain-four-gvisor-flaws-to.html)

### Inferences
- Reco: parse Compose into an internal model using an **allowlist**, reject unknown keys, then have the agent generate the containers. Never pass the tenant's file to `docker compose up`.
- Reject: host binds, `privileged`, `cap_add`, `devices`, host namespaces, `security_opt`, `provider`, external networks/volumes, file-based secrets/configs, direct host ports, `traefik.*` labels.
- Force: quotas, `no-new-privileges`, dropped capabilities, PID limit, log rotation, ownership labels.
- Enable userns-remap from day one; evaluate gVisor per workload. Ideally keep the control plane off the tenant host; on one server, that shared host is the main residual risk.

## Web terminal

### Takeaway
Browser → control plane WebSocket → agent → Docker exec API, with no shell anywhere in the path.

### Cited Findings
- Dokploy had command injection in its WebSocket endpoints: terminal ([CVE-2026-24841](https://nvd.nist.gov/vuln/detail/CVE-2026-24841)) and logs ([CVE-2026-45633](https://osv.dev/vulnerability/CVE-2026-45633)).
- The exec API takes `Cmd` as an array, supports TTY and has a resize endpoint — [API spec](https://docs.docker.com/reference/api/engine/version/v1.52.yaml)
- OWASP: allowlist `Origin`, no tokens in URLs, authorize each action, close sockets on logout, cap message size (typically 64 KB), log connections but not full contents — [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html)

### Inferences
- Reco: client sends a service ID, never a container ID; server resolves it and the agent rechecks labels. Dedicated `terminal` permission, recent 2FA, single-use short-lived ticket, idle and absolute timeouts, session cap.
- Audit who, service, start, end and IP. Make recording opt-in, since keystrokes can contain secrets.

## Push-triggered deployments

### Cited Findings
- GitHub: verify the secret, answer 2XX within 10 s, queue the work, deduplicate on `X-GitHub-Delivery` (kept on redelivery) — [GitHub](https://docs.github.com/en/webhooks/using-webhooks/best-practices-for-using-webhooks)
- Installation tokens last 1 hour — [GitHub](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app)

### Inferences
- Reco: bind each installation and repository to a tenant server-side; deploy an exact commit SHA; one deployment at a time per service, newest wins; no secrets for fork pull requests.

## One server, then several

### Cited Findings
- Dokploy manages remote servers using an IP, port, username and SSH key — [Dokploy](https://docs.dokploy.com/docs/core/remote-servers)
- Portainer Edge agents poll outbound (every 5 s by default), need no inbound port, and enrol with a join token — [Portainer](https://docs.portainer.io/advanced/edge-agent)

### Inferences
- Reco: agent from day one, even locally. It opens an outbound mTLS stream, enrols with a single-use token, and receives a short-lived certificate. Put `server_id` on every resource. SSH only for installation.

## Proxy, TLS and domains

### Takeaway
Reco: Caddy, configured by the agent. Traefik with its HTTP provider is a sound second choice. Never route from tenant labels.

### Cited Findings
- [Caddy 2.11.9](https://github.com/caddyserver/caddy/releases/latest): zero-downtime API changes with rollback; its docs advise protecting the admin endpoint, e.g. a permissioned Unix socket — [API](https://caddyserver.com/docs/api). On-demand TLS must be restricted by an `ask` endpoint; shared storage allows clustering — [HTTPS](https://caddyserver.com/docs/automatic-https)
- [Traefik 3.8.3](https://github.com/traefik/traefik/releases/latest): HTTP provider polls every 5 s by default — [docs](https://doc.traefik.io/traefik/reference/install-configuration/providers/others/http/). Multiple instances with Let's Encrypt are unsupported — [docs](https://doc.traefik.io/traefik/reference/install-configuration/tls/certificate-resolvers/acme/)
- Let's Encrypt: 50 certificates per registered domain per 7 days, 5 per exact name set per 7 days, 300 orders per account per 3 h; ARI renewals are exempt — [limits](https://letsencrypt.org/docs/rate-limits/)
- Default certificates drop to 64 days on 10 February 2027 and 45 days on 16 February 2028 — [Let's Encrypt](https://letsencrypt.org/2025/12/02/from-90-to-45)
- A TXT token tied to the account blocks takeover; randomized default hostnames reduce dangling-DNS risk — [Microsoft](https://learn.microsoft.com/en-us/azure/app-service/reference-dangling-subdomain-prevention)

### Inferences
- Reco: one wildcard certificate (DNS-01) for platform subdomains, on a domain separate from the dashboard. Custom domains: globally unique row, tenant-specific TXT proof, periodic recheck, and `ask` approving only verified, active domains.

## Network isolation

### Cited Findings
- Default pools allow about 31 networks (my calculation); smaller subnets raise that — [Docker](https://docs.docker.com/engine/network/)
- Other bridge networks reach a container only via published ports. Containers on an `internal` network can still reach host services on the bridge address unless gateway mode is `isolated` — [Docker](https://docs.docker.com/engine/network/port-publishing/)
- Custom filters belong in `DOCKER-USER` — [Docker](https://docs.docker.com/engine/network/firewall-iptables/)

### Inferences
- Reco: one network per project, /24 or smaller pools. Block 169.254.0.0/16, private ranges and SMTP in `DOCKER-USER`, and container-to-host traffic in `INPUT`.

## Zero-downtime deployment

### Cited Findings
- Kamal Proxy's pattern: start new, health check, switch, drain old, then remove; a failed check stops the deployment — [Kamal Proxy](https://github.com/basecamp/kamal-proxy)

### Inferences
- Reco: immutable releases (image digest + config). Rollback reactivates an old release. The agent reconciles desired and actual state on Docker events plus a periodic scan. Services with volumes need stop-then-start.

## Secrets and access

### Cited Findings
- AES-GCM with envelope encryption, KEK stored apart from data — [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html)
- `__Host-` cookies, session ID renewal on privilege change, idle and absolute timeouts — [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)

### Inferences
- Reco: tenant filter in one mandatory data layer plus Postgres RLS; hashed, scoped, expiring API tokens; 2FA required for admins; append-only audit log.

## Logs, metrics and databases

### Cited Findings
- SSE is one-way and reconnects itself; limited to 6 connections per browser and domain without HTTP/2 — [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events)
- `json-file` does not rotate by default; Docker recommends `local` — [Docker](https://docs.docker.com/engine/logging/configure/)
- VictoriaLogs: single binary, 7-day default retention, disk caps, tenant IDs without per-tenant authorization — [docs](https://docs.victoriametrics.com/victorialogs/).
- `pg_dump` is consistent, does not block normal operations, and generally loads into newer versions — [PostgreSQL](https://www.postgresql.org/docs/current/backup-dump.html)
- pgBackRest supports S3, encryption and point-in-time recovery — [guide](https://pgbackrest.org/user-guide.html). Archived in April 2026, later [revived](https://blog.vonng.com/en/pg/pgbackrest-resume/); 2.60.2 shipped 21 December — [repo](https://github.com/pgbackrest/pgbackrest)

### Inferences
- Reco: SSE for logs and metrics, WebSocket for the terminal only. VictoriaLogs + VictoriaMetrics behind the control plane; billing usage aggregates in Postgres.
- Databases: private network, generated credentials, scheduled `pg_dump` to S3, restore into a new instance, automated restore tests. Point-in-time recovery later.

## Not verified

- Docker access addition: full list of dangerous Compose keys (mine is not exhaustive), Compose SDK behaviour with untrusted files, exec under gVisor, GitLab/Gitea webhooks.
- Whether Caddy reloads drop WebSockets, and whether Traefik supports ARI (its ACME page does not mention it).
- Let's Encrypt `dns-persist-01` in production: not deployed as of June 2026; later status unknown.
- Backups for MySQL, MongoDB and Redis; log and metrics store performance; nothing here was tested.
- Some CVE details come from search summaries only; advisory lists were read on page one only.
