# Self-hosted PaaS platforms: prior art and quota gaps

As of 28 December 2026. Pages were mostly read through a summarising fetch tool; check wording before quoting.

## 1. Architectures

### Takeaway
Dokploy is one Node service with Postgres, Traefik and Swarm, and reaches other servers over SSH. Its in-memory queue is a known weak point.

### Cited Findings
- **Dokploy**: Node server (tRPC + REST, React UI), `postgres:16`, Traefik, all on a Swarm manager. No Redis: deployments are queued in memory. It uses the Docker socket locally and SSH for remote servers; a metrics agent is optional. — [Architecture docs](https://docs.dokploy.com/docs/core/architecture)
- **Coolify**: a build server builds the image, pushes it to a registry, and the deployment server pulls it. Compose apps always build on the deployment server. — [Build servers](https://coolify.io/docs/core/infrastructure/servers/build-servers)

| Project | Main language | Licence (GitHub) | Latest stable seen | Stars |
|---|---|---|---|---|
| [Dokploy](https://github.com/Dokploy/dokploy) | TypeScript | Mixed, see 6 | v0.32.0, 2026-12-24 | 39k |
| [Coolify](https://github.com/coollabsio/coolify) | PHP | Apache-2.0 | v4.7.13, 2026-12-19 | 69k |
| [CapRover](https://github.com/caprover/caprover) | TypeScript | Not recognised by GitHub | v1.17.0, 2026-12-12 | 15k |
| [Dokku](https://github.com/dokku/dokku) | Go | MIT | v0.38.34, 2026-10-30 | 32k |
| [Kamal](https://github.com/basecamp/kamal) | Ruby | MIT | v2.13.0, 2026-12-18 | 15k |
| [Canine](https://github.com/CanineHQ/canine) (Kubernetes) | Ruby | Apache-2.0 | no releases | 3k |

## 2. Features

### Takeaway
Dokploy and Coolify set the baseline: git deploys, previews, rollback, compose, databases, backups, roles, API and MCP.

### Cited Findings
- **Dokploy** documents previews, rollbacks, build servers, concurrent builds, monitoring, API, CLI, SDK and MCP. Custom roles, audit logs, SSO, SCIM, whitelabel and resource limits sit in its Enterprise section. — [Docs index](https://docs.dokploy.com/llms.txt)
- **Coolify 4.8.0 release candidates** (not stable) add `coolify.json` config-as-code, replicas (up to 20 per server), load balancing, server-scoped API tokens, and admin approval for fork PR previews. — [Releases](https://github.com/coollabsio/coolify/releases)

## 3. Quotas per user or team

### Takeaway
I found no aggregate CPU/RAM/disk quota per user or team in Dokploy or Coolify. The closest feature is Dokploy's paid per-server profiles, which exclude builds.

### Cited Findings
- **Dokploy resource limit profiles** (merged 2026-12-21, listed in v0.32.0): CPU and memory per service type, assigned per server. Values above the profile are lowered at deploy time. Enterprise licence required. The PR states that **builds are not limited**. Compose limits are applied to running containers after start. — [PR 6413](https://github.com/Dokploy/dokploy/pull/6413), [Releases](https://github.com/Dokploy/dokploy/releases)
- **Open request for a shared project budget** (for example 4 GB and 2 CPUs), motivated by hosting several clients on one server. No maintainer reply. — [Issue 5550](https://github.com/Dokploy/dokploy/issues/5550)
- **Open PR for `--cgroup-parent` on builds**: covers Dockerfile and static builds only, because Nixpacks has no such option; Railpack, Paketo and Compose are also excluded. — [PR 5394](https://github.com/Dokploy/dokploy/pull/5394)
- **Coolify** limits CPU and memory per application; `0` means no limit. — [Resource limits](https://coolify.io/docs/applications/configuration/resource-limits)
- **Coolify** has a concurrent-build limit per build server; excess deployments wait. — [Build servers](https://coolify.io/docs/core/infrastructure/servers/build-servers)
- **Open Coolify request**: cap running previews per application, since they can exhaust RAM and CPU. — [Issue 9064](https://github.com/coollabsio/coolify/issues/9064)
- **Easypanel** users request per-user vCPU, RAM and storage quotas (title seen only). — [Feedback board](https://feedback.easypanel.io/feature-requests/p/manage-project-resource-quotas-and-overcommitment-vcpu-ram-storage-between-users)

## 4. Security

### Takeaway
Both leading platforms have repeatedly let low-privilege members run commands on the host or reach other tenants. Copying their "shell string + Docker socket" design is unsafe for untrusted users.

### Cited Findings
NVD keyword counts on 2026-12-28, all years: Dokploy 77 (at least one unrelated), Coolify 88, Easypanel 9, Dokku 6, CapRover 0. — [NVD API](https://services.nvd.nist.gov/rest/json/cves/2.0?keywordSearch=dokploy).

**Dokploy**
- [CVE-2026-45631](https://nvd.nist.gov/vuln/detail/CVE-2026-45631) (10.0): hardcoded auth secret fallback; unauthenticated takeover and host commands. Fixed in 0.29.3.
- [CVE-2025-53825](https://nvd.nist.gov/vuln/detail/CVE-2025-53825) (9.8): opening a PR on a public repository ran code through previews. Fixed in 0.24.3.
- [CVE-2026-72863](https://nvd.nist.gov/vuln/detail/CVE-2026-72863) (9.9): terminal and log WebSockets checked login but not permissions. Fixed in 0.29.13, yet [CVE-2026-129316](https://nvd.nist.gov/vuln/detail/CVE-2026-129316) (9.9) hit the same handlers from 0.29.13 to 0.31.0.
- [CVE-2026-72901](https://nvd.nist.gov/vuln/detail/CVE-2026-72901) (9.9): a member runs host commands through a volume name.
- [CVE-2026-116068](https://nvd.nist.gov/vuln/detail/CVE-2026-116068) (8.8): control of other tenants' applications by supplying their ID.

**Coolify**
- [CVE-2025-22612](https://nvd.nist.gov/vuln/detail/CVE-2025-22612) (10.0): any user could read private keys.
- [CVE-2026-59737](https://nvd.nist.gov/vuln/detail/CVE-2026-59737) (9.9): incomplete Compose validation available to ordinary members. Affects 4.0.0-beta.436 until 4.2.0.
- [CVE-2026-48739](https://nvd.nist.gov/vuln/detail/CVE-2026-48739) (9.9): attaching networks or servers with client-supplied IDs. Fixed in 4.1.1.

**Dokku**
- [CVE-2026-54636](https://nvd.nist.gov/vuln/detail/CVE-2026-54636) (9.9): shell characters in `app.json` cron commands. Fixed in 0.38.7.

**Incidents**
- Users report fresh Dokploy installs compromised by miners soon after going online. These are unconfirmed user reports, seen in search results only. — [Issue 5156](https://github.com/Dokploy/dokploy/issues/5156)
- Sources conflict on whether Coolify's CVE-2026-34038 was exploited: [one says yes](https://labs.cosmicbytez.ca/security/cve-2026-34038), [another reports no confirmed exploitation](https://hostzero.com/articles/is-coolify-safe-2026-cves).

## 5. User complaints

### Takeaway
Builds starving production, stuck deployments and disks filled by images recur.

### Cited Findings
- Two parallel builds exhausted a small host; the deployment then stayed "running" and blocked the queue. A later user saw a job stuck about ten hours, with no working cancel. — [Dokploy 4461](https://github.com/Dokploy/dokploy/issues/4461)
- Similar: [Dokploy 2914](https://github.com/Dokploy/dokploy/issues/2914) (server unresponsive during build), [Coolify 6656](https://github.com/coollabsio/coolify/issues/6656) (Next.js rebuild consumes all memory).
- Disk grew from 15 to over 25 GB in days after about 50 deployments (search excerpt). — [Dokploy discussion 1901](https://github.com/Dokploy/dokploy/discussions/1901)

## 6. Licences

### Takeaway
Coolify, Dokku, Kamal and Canine use permissive licences. Dokploy is open core.

### Cited Findings
- Dokploy: Apache 2.0, except content under any `/proprietary` directory, governed by `LICENSE_PROPRIETARY`. — [LICENSE.MD](https://raw.githubusercontent.com/Dokploy/dokploy/canary/LICENSE.MD)

### Inferences
- Avoid copying Dokploy's `/proprietary` code; keep notices when reusing Apache or MIT code.

## Recommendations (inferences)

1. **Make quotas the core.** Give each user a budget for CPU, RAM, disk, app count, running previews and concurrent builds. Reject or queue at admission, and enforce with a per-user cgroup parent.
2. **Run builds inside the quota too**, in an isolated builder with CPU, RAM, disk and time limits. This is the clearest gap in both leaders.
3. **Never expose the Docker socket or raw Compose to untrusted users.** Offer Docker-like actions (logs, terminal, restart, Compose import) through an API that allowlists fields and rebuilds the specification. Add stronger container isolation.
4. **No shell strings.** Use the Docker API and argument arrays; treat names, paths, branches and passwords as hostile.
5. **Scope every lookup by tenant** in one shared layer, including WebSockets, and test cross-tenant access automatically.
6. **Use a durable queue** with timeouts, real cancellation and recovery after restart.
7. **Block fork PR previews by default**, and give them no production secrets.
8. **Generate secrets at install** and refuse to start without them.
9. **Meter usage from the first version**, since billing depends on it, and count images, cache, volumes and logs against disk quota.

## Not verified

- Internals and features of CapRover, Dokku, Kamal, Canine and Easypanel; quotas there were not checked. Sliplane was not covered.
- Coolify's database, queue and proxy, and its role model.
- The Dokploy resource-limits, concurrent-builds and permissions pages themselves; defaults and free-tier limits are unknown.
- The text of `LICENSE_PROPRIETARY`, and CapRover's licence.
- CVE details beyond NVD descriptions; scores are the highest listed in NVD. GitHub advisories failed to download.
- Reddit complaints.
- "No per-user quota" rests on docs indexes, issue searches and release notes, not a code review.
