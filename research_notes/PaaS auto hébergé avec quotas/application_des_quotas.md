# Enforcing per-user quotas on Docker hosts (Docker 29.x, December 2026)

Desk research only; nothing was run. "Source code" means the moby `docker-v29.10.2` tag.

## Sourced facts

### CPU, memory, processes
- `memory.max` is a hard limit that triggers the OOM killer; `memory.high` only throttles; `pids.max` makes process creation fail; `cpu.max` caps CPU time per period. Child limits may add up to more than the parent's. — [Kernel](https://docs.kernel.org/admin-guide/cgroup-v2.html)
- systemd resource controls apply to slices, and a unit's effective memory limit is the strictest among itself and its parent slices. — [systemd](https://www.freedesktop.org/software/systemd/man/latest/systemd.resource-control.html)
- runc maps memory to `MemoryMax`, reservation to `MemoryLow`, shares to `CPUWeight`, pids to `TasksMax`. Dashes in slice names denote sub-slices. — [runc](https://raw.githubusercontent.com/opencontainers/runc/main/docs/systemd.md)
- Per-container `CgroupParent` overrides the daemon default. With the systemd driver it must end in `.slice`. — source code: [oci_linux.go](https://github.com/moby/moby/blob/docker-v29.10.2/daemon/oci_linux.go), [daemon_unix.go](https://github.com/moby/moby/blob/docker-v29.10.2/daemon/daemon_unix.go)
- Clients can set or omit the parent freely; an open issue asks for the daemon to impose it. — [moby #53401](https://github.com/moby/moby/issues/53401)
- Another container's cgroup cannot serve as the parent: adding `--cpus` then fails on v2. — [for-mac #6288](https://github.com/docker/for-mac/issues/6288)
- **Compose** passes `cgroup_parent` and `storage_opt` through; `deploy.resources.limits` overrides service-level limits. — [create.go](https://raw.githubusercontent.com/docker/compose/main/pkg/compose/create.go)
- **Swarm** maps memory, swap, CPU and pids, but its resource mapping sets no cgroup parent. — source code: [container.go](https://github.com/moby/moby/blob/docker-v29.10.2/daemon/cluster/executor/container/container.go)

### Disk
- Fresh Docker 29 installs default to the containerd image store; upgrades keep overlay2. It stores images compressed and uncompressed, outside the Docker data directory, and is unavailable with `userns-remap`. — [Docker](https://docs.docker.com/engine/storage/containerd/)
- **With that store, `--storage-opt size` appears to be silently ignored.** `createLayer` receives the option but never uses it. This is a reading of the code, not a test. — [image_snapshot.go](https://github.com/moby/moby/blob/docker-v29.10.2/daemon/containerd/image_snapshot.go)
- The size option works with overlay2 only on XFS mounted with `pquota`. — [dockerd](https://docs.docker.com/reference/cli/dockerd/)
- The containerd PR adding overlayfs quotas was closed unmerged. — [#5859](https://github.com/containerd/containerd/pull/5859) The EROFS snapshotter offers a `default_size` quota. — [containerd](https://containerd.io/docs/2.3/snapshotters/erofs/)
- The local volume driver accepts `size`, and returns an error if quotas are unsupported. — [local_unix.go](https://github.com/moby/moby/blob/docker-v29.10.2/daemon/volume/local/local_unix.go) Docker's quota code covers XFS only and is disabled inside a user namespace. — [projectquota.go](https://github.com/moby/moby/blob/docker-v29.10.2/daemon/internal/quota/projectquota.go)
- The default `json-file` log driver does not rotate. — [Docker](https://docs.docker.com/engine/logging/configure/) `local` keeps about 100 MB per container (5 files of 20 MB). — [Docker](https://docs.docker.com/engine/logging/drivers/local/)

### Network and block I/O
- Docker has no native per-container bandwidth limit; the usual route is `tc` on the host-side veth. — [guide](https://oneuptime.com/blog/post/2026-03-20-docker-container-bandwidth-tc/view) (secondary source, search excerpt). Shaping traffic leaving the container needs an IFB device. — [CNI](https://www.cni.dev/plugins/v1.0/meta/bandwidth)
- `io.max` limits bandwidth and IOPS per device. Buffered writes are attributed correctly only on ext2, ext4, btrfs, f2fs and xfs. — [Kernel](https://docs.kernel.org/admin-guide/cgroup-v2.html)

### Access for untrusted tenants
- Docker says only trusted users should control the daemon, since it can share host directories with containers. — [Docker](https://docs.docker.com/engine/security/)

| Option | Limits hold? | Main caveats |
|---|---|---|
| Platform API; tenants never reach the socket | Yes, if the platform sets every limit (inference) | All filtering is our code |
| Authorization plugin | Only as good as its filter | Skips gRPC and sees only the first request of exec ([Docker](https://docs.docker.com/engine/extend/plugins_authorization/)). Bodies over 1 MB bypassed plugins until 29.3.1 ([CVE-2026-34040](https://osv.dev/vulnerability/CVE-2026-34040)) |
| Socket proxy | No quota logic found | Filters by API section and method ([Tecnativa](https://github.com/Tecnativa/docker-socket-proxy)) |
| Rootless daemon per tenant | Needs cgroup v2 and systemd; by default only memory and pids are delegated ([Docker](https://docs.docker.com/engine/security/rootless/tips/)) | No Docker XFS quotas (user namespace); a per-user slice cap is plausible, not verified |
| Sysbox | Yes: inner cgroups can only divide the outer container's share ([Sysbox](https://github.com/nestybox/sysbox/blob/master/docs/user-guide/security.md)) | Weaker isolation than VMs or gVisor ([Sysbox](https://github.com/nestybox/sysbox)). Docker 29.5+ reportedly needs two features disabled ([third party](https://docs.lium.io/providers/nodes/sysbox.md)) |
| gVisor | Yes: sandbox threads and memory count against the container's cgroup ([gVisor](https://gvisor.dev/docs/architecture_guide/resources/)) | Docker inside it needs extra flags ([gVisor](https://gvisor.dev/docs/tutorials/docker-in-gvisor/)) |

### Compose files
- `use_api_socket` mounts `/var/run/docker.sock` into the container. — [apiSocket.go](https://github.com/docker/compose/blob/main/pkg/compose/apiSocket.go)
- Fields to reject by default (our judgment; names from the [Compose spec](https://github.com/compose-spec/compose-spec/blob/main/container_spec.md) and [HostConfig](https://github.com/moby/moby/blob/docker-v29.10.2/api/types/container/hostconfig.go)):
  - **Privileges:** `privileged` (also in `post_start`), `cap_add`, `security_opt`, `devices`, `device_cgroup_rules`, `gpus`, `runtime`, `sysctls`, `use_api_socket`, `provider`
  - **Host or foreign namespaces:** `host` or `container:` values of `network_mode`, `pid`, `ipc`, `uts`, `userns_mode`, `cgroup`; also `volumes_from`
  - **Host paths:** bind mounts, local volumes with `driver_opts`, and `env_file`, `label_file`, `extends`, `include`, file-based `configs`/`secrets` or build contexts outside the project
  - **Limit evasion:** `cgroup_parent`, `oom_kill_disable`, `oom_score_adj`, `ulimits`, `logging`, `storage_opt`

### Orchestrators

| Tool | Per-user total | Cost and limits |
|---|---|---|
| Docker + slices | Kernel-enforced on each host | Lightest; cross-host totals are ours to build |
| Swarm | None found | Only a daemon-wide cgroup parent |
| Kubernetes/k3s | `ResourceQuota` per namespace, checked at admission, with no effect on existing objects ([K8s](https://kubernetes.io/docs/concepts/policy/resource-quotas/)); does not cover network traffic ([K8s](https://kubernetes.io/docs/concepts/security/multi-tenancy/)) | k3s server minimum 2 cores and 2 GB ([k3s](https://docs.k3s.io/installation/requirements)); about 1.6 GB RAM measured with a workload ([k3s](https://docs.k3s.io/reference/resource-profiling)) |
| Nomad | Quotas queue excess work | Enterprise only ([HashiCorp](https://developer.hashicorp.com/nomad/docs/govern/resource-quotas)) |

### Metering and billing
Accuracy and tamper ratings are inferences: host-side counters are out of a tenant's reach unless they escape the container or control the daemon.

| Metric | Source | Accuracy | Main risk |
|---|---|---|---|
| CPU-seconds | `cpu.stat` `usage_usec`, or the stats API (same counter × 1000) | High: cumulative | Usage since the last sample is lost when a container is removed |
| GB-hours | `memory.current`, sampled | Depends on interval | Misses spikes; includes page cache; shared memory is charged to only one cgroup |
| Network | Stats API interface counters | Good for total bytes | Mixes internal and internet traffic |
| Disk | Project quota or `/system/df` | Point in time | Shared image layers need an allocation rule |

- The stats API reads network counters per interface; on v2, its memory `Failcnt` is the `oom` event count. — [stats_unix.go](https://github.com/moby/moby/blob/docker-v29.10.2/daemon/stats_unix.go)
- Under gVisor, use `memory.current`, because `memory.stat` can understate usage. — [gVisor](https://gvisor.dev/docs/architecture_guide/resources/)
- **OOM:** Docker sets `OOMKilled` and emits an `oom` event. — [monitor.go](https://github.com/moby/moby/blob/docker-v29.10.2/daemon/monitor.go) `memory.events` also counts `oom_kill`, across the whole subtree. **Throttling:** the throttling counters in `cpu.stat` reflect only that cgroup's own limit, so read both slice and container. — [Kernel](https://docs.kernel.org/admin-guide/cgroup-v2.html)

## Recommendations

1. **Expose a platform API, never the socket.** Deploy, logs, terminal, restart and volumes each become a call that checks ownership. Run tenant containers under gVisor where compatible.
2. **Create one systemd slice per user** with `MemoryMax`, `MemorySwapMax`, `CPUQuota` and `TasksMax`; force `cgroup_parent` and set limits on every container. Also check quotas in the database before deploying, for clear errors and multi-host totals.
3. **Parse Compose files into an allowlisted model and regenerate them.** Validate after interpolation and merging, and reject unknown fields.
4. **Decide storage before installing.** Use XFS with `pquota` for volumes. For container layers, choose overlay2 (quotas work, but a legacy driver) or the containerd store (no size limit found). Force the `local` log driver and check image size before deployment.
5. **Isolate builds** in a separate builder with [memory and CPU limits](https://docs.docker.com/build/builders/drivers/docker-container/); its `cgroup-parent` option is documented only for the cgroupfs driver.
6. **Bill from cumulative counters.** Store container ID, start time and raw value; add positive differences and treat a new ID or a lower value as a reset. Sample every 10–30 s (a judgment, not a benchmark) and on stop events.
7. **Start with Docker plus slices on one server.** Keep scheduling behind an interface so k3s stays possible.

## Not verified

- **Any behaviour on a real host**, notably a slice capping several containers and the ignored `storage-opt`.
- **Docker Desktop/WSL2.** One [forum post](https://forums.docker.com/t/cgroup-v2-the-saga-continues/139329) shows cgroupfs with v2, so slices and XFS quotas may not work there. Test quotas on a Linux VM.
- **Quota bypass:** whether root in a container without a user namespace can change its files' XFS project ID. Test this before relying on disk quotas.
- eBPF accounting that separates internet from internal traffic.
- gVisor application compatibility and overhead; Sysbox on Docker 29 from an official source.
- ext4 project quotas, loopback images, and metering sampling cost.
- Whether slice counters survive container removal and slice restarts.
