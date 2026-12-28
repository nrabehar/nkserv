import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { type Limits } from '../../shared/types.ts'
import { dockerApi, dockerRequest, ignoreMissing, readText } from '../docker/client.ts'
import { execInContainer } from '../docker/exec.ts'

const HELPER = 'nkserv-cgroup'

let driver = 'cgroupfs'
let direct = false

export async function initCgroups(): Promise<Record<string, unknown>> {
  const info = await dockerApi('GET', '/info')
  if (info.CgroupVersion !== '2') throw new Error('cgroup v2 est nécessaire pour appliquer les quotas')
  driver = info.CgroupDriver
  direct = process.platform === 'linux' && existsSync('/sys/fs/cgroup/cgroup.controllers')
  if (!direct) {
    // Docker Desktop : le noyau est dans une machine virtuelle, on y accède par un petit conteneur.
    await dockerApi('DELETE', `/containers/${HELPER}?force=1`).catch(ignoreMissing)
    await ensureImage('alpine:3').catch(() => {})
    await dockerApi('POST', `/containers/create?name=${HELPER}`, {
      Image: 'alpine:3',
      Cmd: ['sleep', 'infinity'],
      Labels: { 'nkserv.system': '1' },
      HostConfig: {
        Privileged: true,
        CgroupnsMode: 'host',
        NetworkMode: 'none',
        Memory: 32 << 20,
        RestartPolicy: { Name: 'unless-stopped' },
        Init: true,
      },
    })
    await dockerApi('POST', `/containers/${HELPER}/start`)
  }
  return info
}

async function ensureImage(image: string) {
  try {
    await dockerApi('GET', `/images/${image}/json`)
  } catch {
    await readText(await dockerRequest('POST', `/images/create?fromImage=${encodeURIComponent(image)}`))
  }
}

const cgroupNames = (kind: 'apps' | 'build', userId: string) => {
  const id = userId.replaceAll('-', '')
  return driver === 'systemd'
    ? { parent: `nkserv-${kind}${id}.slice`, dirs: ['nkserv.slice', `nkserv.slice/nkserv-${kind}${id}.slice`] }
    : { parent: `/nkserv/${kind}-${id}`, dirs: ['nkserv', `nkserv/${kind}-${id}`] }
}

/** Crée ou met à jour le plafond. Renvoie le groupe parent à imposer aux conteneurs. */
export async function setUserCap(
  kind: 'apps' | 'build',
  userId: string,
  cap: { cpu: number; memoryMb: number; pids: number },
): Promise<string> {
  const { parent, dirs } = cgroupNames(kind, userId)
  const leaf = dirs[1]!
  const files: [string, string][] = [
    [`${dirs[0]}/cgroup.subtree_control`, '+cpu +memory +pids'],
    [`${leaf}/memory.max`, String(Math.round(cap.memoryMb) * 1048576)],
    [`${leaf}/memory.swap.max`, '0'],
    [`${leaf}/cpu.max`, `${Math.round(cap.cpu * 100000)} 100000`],
    [`${leaf}/pids.max`, String(cap.pids)],
  ]
  if (direct) {
    await mkdir(`/sys/fs/cgroup/${leaf}`, { recursive: true })
    for (const [file, value] of files) await writeFile(`/sys/fs/cgroup/${file}`, value)
  } else {
    const result = await execInContainer(HELPER, [
      'sh',
      '-ec',
      'cd /sys/fs/cgroup; mkdir -p "$1"; shift; while [ $# -gt 0 ]; do printf %s "$2" > "$1"; shift 2; done',
      'sh',
      leaf,
      ...files.flat(),
    ])
    if (result.code !== 0) throw new Error(`Plafond non appliqué : ${result.err.trim()}`)
  }
  return parent
}

export const appCapFor = (limits: Limits, extraMb = 0) => ({
  cpu: limits.cpu,
  memoryMb: limits.memoryMb + extraMb,
  pids: limits.pids,
})
