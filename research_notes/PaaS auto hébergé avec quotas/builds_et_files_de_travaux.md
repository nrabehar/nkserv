# Builds of untrusted code and job queues

State on 28 Dec 2026. Research was stopped early on request. Unsourced design advice is under Inferences; unchecked points are under Gaps.

## 1. Which builder?

### Takeaway
Use Railpack by default, plus Dockerfile and static modes. Do not start on Nixpacks.

### Cited Findings
| Tool | Version | Licence | Status |
|---|---|---|---|
| [Railpack](https://github.com/railwayapp/railpack) | v0.46.2 (22 Dec 2026) | MIT | Active, still 0.x |
| [Nixpacks](https://github.com/railwayapp/nixpacks) | v1.41.0 (Oct 2025) | MIT | README: "maintenance mode", recommends Railpack |
| [pack (Buildpacks)](https://github.com/buildpacks/pack) | v0.41.0 (11 Dec 2026) | Apache-2.0 | Active |
| [BuildKit](https://github.com/moby/buildkit) | v0.35.2 (10 Dec 2026) | Apache-2.0 | Active |

- Railpack covers Bun, C/C++, Deno, .NET, Elixir, Gleam, Go, Java, Node, PHP, Python, Ruby, Rust, shell, static sites and Zig — [Railpack languages](https://railpack.com/_llms-txt/languages-reference.txt)
- Railway claims base images 38% smaller (Node) and 77% smaller (Python) than Nixpacks. This is a vendor figure — [Railway](https://blog.railway.com/p/introducing-railpack)
- For platforms, Railpack recommends `railpack prepare` (writes a JSON plan), then BuildKit with the `ghcr.io/railwayapp/railpack-frontend` image, same version for both. Exit code 75 means retry; 1 means the app cannot be planned — [Railpack production guide](https://railpack.com/platforms/running-railpack-in-production)
- Buildpacks: with an untrusted builder, `pack` should separate the phases that hold registry credentials from those running buildpack code — [Buildpacks docs](https://buildpacks.io/docs/for-platform-operators/how-to/integrate-ci/pack/concepts/trusted_builders/)

### Inferences
- Railpack, Dockerfile and static builds can all go through one BuildKit pipeline, so limits are written once. Buildpacks would need a second one; defer them.

### Gaps
- No independent image size benchmark found.

## 2. How to limit CPU, memory, disk and time?

### Takeaway
Put the limit on a dedicated BuildKit container, not only on the build command. The new per-step limits help but do not cap a whole build.

### Cited Findings
- Why flags surprised people: BuildKit deduplicates parallel work, so maintainers said cgroup flags did not fit its design — [moby #40379](https://github.com/moby/moby/issues/40379). `--cpuset-cpus` was accepted but ignored — [buildkit #1276](https://github.com/moby/buildkit/issues/1276)
- This changed in 2026: BuildKit v0.31.0 added per-step CPU and memory limits — [release](https://github.com/moby/buildkit/releases/tag/v0.31.0). Buildx v0.35.0 exposes them as `--resource`, and needs Dockerfile frontend v1.25.0+ — [release](https://github.com/docker/buildx/releases/tag/v0.35.0)
- `--resource` applies to each step separately, not to the build. If one step is requested with different limits, the most relaxed limits win — [buildx reference](https://github.com/docker/buildx/blob/master/docs/reference/buildx_build.md#resource)
- The `docker-container` driver accepts `memory`, `memory-swap`, `cpu-quota`, `cpu-period`, `cpuset-cpus` and `cgroup-parent` for the whole builder. `cgroup-parent` applies only with the cgroupfs driver — [Docker docs](https://docs.docker.com/build/builders/drivers/docker-container/)
- That driver creates a privileged container — [driver source](https://github.com/docker/buildx/blob/master/driver/docker-container/driver.go)
- `buildkitd.toml` has `max-parallelism` (parallel steps), `reservedSpace`, `maxUsedSpace`, `minFreeSpace` and GC policies — [BuildKit config](https://github.com/moby/buildkit/blob/master/docs/buildkitd.toml.md)
- Step logs are cut at 2 MiB and 200 KB/s by default, set by `BUILDKIT_STEP_LOG_MAX_SIZE` and `BUILDKIT_STEP_LOG_MAX_SPEED` — [source](https://github.com/moby/buildkit/blob/master/util/progress/logs/logs.go)
- Railway found build steps starving `buildkitd`, which left builds stuck. The fix was sibling cgroups with a guaranteed floor for the daemon — [Railway, May 2026](https://blog.railway.com/p/new-builder-scale-big)
- Reference limits: Render Starter gives 2 CPU / 8 GB, and cancels at 120 minutes or above 16 GB disk — [Render](https://render.com/docs/build-pipeline.md). Vercel stops builds at 45 minutes — [Vercel](https://vercel.com/docs/limits)

### Inferences
Suggested starting values, to be tuned per plan:

| Limit | Start | Enforced by |
|---|---|---|
| CPU / memory | 2 CPU / 4 GB, no extra swap | Builder container |
| Duration | 15 min | Worker deadline, then kill the container |
| Source | 500 MB, plus a file count cap | Worker, during clone or upload |
| Context | 500 MB after `.dockerignore` | Worker, before the build |
| Image | 2 GB | Check exported size before accepting it |
| Logs | 10 MB per build | Log collector, as BuildKit's cap is per step |
| Cache | 5 GB per user | `maxUsedSpace` plus a disk quota |

- GC is cleanup, not a hard quota: a running build can exceed it. Use a size-limited filesystem as well.
- For usage billing, record CPU-seconds, peak memory and duration from the builder's cgroup.

## 3. How to isolate untrusted builds on one server?

### Takeaway
Use one rootless BuildKit container per build, with a cache volume per user. Move to microVMs when KVM is available. Never expose the host Docker socket or the BuildKit API.

### Cited Findings
- Rootless needs seccomp, AppArmor and systempaths set to `unconfined` in Docker, and uses host networking by default. RootlessKit can give it a separate network namespace — [rootless docs](https://github.com/moby/buildkit/blob/master/docs/rootless.md)
- BuildKit before v0.35.2 let a malicious API client write files outside the state directory. Standard clients could not trigger it; rootless reduces the impact — [GHSA-vwjg-v86h-w7hx](https://github.com/moby/buildkit/security/advisories/GHSA-vwjg-v86h-w7hx)
- CVE-2026-33747: an untrusted frontend chosen by `#syntax` or `BUILDKIT_SYNTAX` could write files outside the state directory; fixed in v0.28.1 — [NVD](https://nvd.nist.gov/vuln/detail/CVE-2026-33747)
- `allowedRepositories` under `frontend."gateway.v0"` restricts frontends; empty means all are allowed — [BuildKit config](https://github.com/moby/buildkit/blob/master/docs/buildkitd.toml.md)
- BuildKit v0.31.0 can route build traffic through a proxy, with policies allowing or blocking requests — [release](https://github.com/moby/buildkit/releases/tag/v0.31.0)
- Railpack mount caches are shared by default; `cache-key` prefixes them per tenant — [Railpack](https://railpack.com/platforms/running-railpack-in-production)

| Option | Finding |
|---|---|
| [gVisor](https://gvisor.dev/docs/tutorials/docker-in-gvisor) | Docker can run inside, with extra flags and tmpfs storage advised. The page does not mention BuildKit |
| [Sysbox](https://github.com/nestybox/sysbox) v0.7.2 | User namespaces, stronger than plain containers, weaker than VMs. Best-effort support |
| [Kata](https://github.com/kata-containers/kata-containers) 4.5.0, [Firecracker](https://github.com/firecracker-microvm/firecracker) v1.19.0 | Actively released microVM options |

- Railway runs BuildKit inside long-lived microVMs — [Railway](https://blog.railway.com/p/new-builder-scale-big). Vercel uses one microVM per build — [InfoQ](https://www.infoq.com/news/2025/01/vercel-hive)

### Inferences
- "Docker access like Dokploy" should mean Dockerfile, Compose, logs and restart through our API. Raw socket access is equivalent to root on the server.
- Rootless containers still share the kernel, so this is a mitigation, not a VM-grade boundary.
- Block private IP ranges, cloud metadata and the control plane from builders.

## 4. How to protect build secrets?

### Cited Findings
- Railpack's plan holds secret names, not values. Values go through `--secret`; `secrets-hash` invalidates layers when they change — [Railpack](https://railpack.com/platforms/running-railpack-in-production)

### Inferences
- Never pass secrets as build arguments. Mask known values in logs, but treat masking as partial: build code can encode or send out any secret it receives. Keep registry push credentials outside the build container.

## 5. Which queue?

### Takeaway
Use Postgres with pg-boss if the backend is Node/TypeScript. It has free per-group concurrency; BullMQ and River charge for it.

### Cited Findings
| Tool | Per-user limits | Notes |
|---|---|---|
| [pg-boss](https://github.com/timgit/pg-boss/blob/master/docs/api/workers.md) 12.43.0, MIT | `groupConcurrency`, across nodes, with tiers | Has expiry and heartbeats |
| [BullMQ](https://docs.bullmq.io/bullmq-pro/groups/concurrency) 6.9.3 | Groups are in Pro only | Needs Redis |
| [River](https://riverqueue.com/docs/pro/concurrency-limits) 0.51.3, MPL-2.0 | Partitioned limits are in Pro only | Go |
| [Temporal](https://github.com/temporalio/documentation/blob/main/docs/develop/task-queue-priority-fairness.mdx) 1.33.0, MIT | Weighted fairness keys, available self-hosted | A separate service to operate |
| [Graphile Worker](https://github.com/graphile/worker) 0.18.1, MIT | Not checked | Postgres |

- pg-boss group limits hold even when capacity is idle. Below the limit, jobs run in priority then creation order, so this is not weighted fairness — [workers docs](https://github.com/timgit/pg-boss/blob/master/docs/api/workers.md)
- Expiry defaults to 15 minutes. Heartbeats are off by default; at 60 s, a dead worker is found in about two minutes. A job can run twice, so handlers must be idempotent — [queues docs](https://github.com/timgit/pg-boss/blob/master/docs/api/queues.md)
- Coolify defaults to 2 concurrent builds and a 3,600 s timeout, and returns HTTP 429 when its queue is full (search extract) — [Coolify](https://coolify.io/docs/core/infrastructure/servers/manage-server). Dokploy defaults to 1 per server — [Dokploy](https://docs.dokploy.com/docs/core/concurrent-builds)

### Inferences
- Keep a `deployments` table as the source of truth and use pg-boss only to run jobs. Check queue depth in the enqueue transaction (for example 1 active and 5 waiting per user).
- For weighted fairness, dispatch the user with the lowest `usage / plan weight` first.
- On a new commit, cancel queued builds for the same app and branch, then abort the running one.
- After a crash, remove orphan builders by label, then retry once. Set job expiry above the build deadline.

## 6. Git integration

### Cited Findings
- Coolify had command injection through its repository field: [CVE-2025-59157](https://nvd.nist.gov/vuln/detail/CVE-2025-59157), fixed in beta.420.7, and [CVE-2025-64424](https://nvd.nist.gov/vuln/detail/CVE-2025-64424), which let a low-privileged member run commands as root.
- BuildKit v0.35.2 fixed cache poisoning by a malicious Git server — [release](https://github.com/moby/buildkit/releases/tag/v0.35.2)

### Inferences
- Start with a GitHub App (scoped, short-lived tokens), then generic webhooks for GitLab and Gitea.
- Verify signatures on the raw body in constant time, and deduplicate by delivery ID.
- Clone in a limited container, never through a shell: argument array, `--` before the URL, HTTPS only, no redirects, `--depth 1`, no submodules by default.
- Resolve the host and reject private addresses at connection time. Shallow clone does not cap size, so also enforce disk and time limits.

## Not verified

### Gaps
- The Git hardening options, GitHub token and signature details, and GitLab/Gitea signature formats were not checked against official docs.
- BuildKit inside gVisor, KVM on the target server, and rootless BuildKit under these limits were not tested.
- No source was found for a built-in BuildKit cap on context or final image size.
- pg-boss group limits were read in the docs, not load-tested. BullMQ Pro and River Pro prices were not collected.
- Suggested limit values are judgement, not measurements.
