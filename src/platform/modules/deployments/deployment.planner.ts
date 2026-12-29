import { type BuildSpec, type DeploySpec, type Unit } from '../../../shared/types.ts'
import { decrypt } from '../../core/crypto.ts'
import { type Row } from '../../core/database.ts'
import { ENGINES } from '../databases/engines.ts'
import { type ComposeUnit, parseCompose } from '../services/compose.parser.ts'

export type DeploymentPlan = {
  units: Omit<Unit, 'env'>[]
  composeEnv?: Record<string, Record<string, string>>
  builds?: Omit<BuildSpec, 'token' | 'env'>[]
  web?: DeploySpec['web']
}

export function planDeployment(service: Row, vols: Row[], tagId: string): DeploymentPlan {
  const config = service.config
  const base = { cpu: Number(service.cpu), memoryMb: service.memory_mb, dependsOn: [] }
  const mounts = (names?: { name: string; path: string }[]) =>
    vols
      .filter((v) => !names || names.some((n) => n.name === v.name))
      .map((v) => ({ id: v.id, path: names ? names.find((n) => n.name === v.name)!.path : v.mount_path, sizeMb: v.size_mb }))
  const web = config.port ? { unit: service.name, port: config.port, path: config.healthPath ?? '/' } : undefined
  if (service.kind === 'compose') {
    const units: ComposeUnit[] = parseCompose(decrypt(config.composeEnc), { cpu: 0.25, memoryMb: 128 })
    const front = units.find((u) => u.name === config.webUnit) ?? units.find((u) => u.port)
    const tag = (unit: ComposeUnit) => `nkserv/${service.id}:${tagId}-${unit.name}`
    const builds = units
      .filter((unit) => unit.build)
      .map((unit) => ({
        url: config.url,
        ref: config.branch,
        root: unit.build!.context,
        mode: 'dockerfile' as const,
        dockerfile: unit.build!.dockerfile,
        tag: tag(unit),
      }))
    return {
      builds: builds.length ? builds : undefined,
      units: units.map((unit) => ({
        name: unit.name,
        image: unit.build ? tag(unit) : unit.image,
        command: unit.command,
        entrypoint: unit.entrypoint,
        cpu: unit.cpu,
        memoryMb: unit.memoryMb,
        dependsOn: unit.dependsOn,
        volumes: mounts(unit.volumes),
      })),
      composeEnv: Object.fromEntries(units.map((u) => [u.name, u.env])),
      web: front?.port ? { unit: front.name, port: front.port, path: config.healthPath ?? '/' } : undefined,
    }
  }
  if (service.kind === 'database')
    return {
      units: [
        {
          ...base,
          curated: true,
          name: service.name,
          image: ENGINES[config.engine as keyof typeof ENGINES].image,
          volumes: mounts(),
          ...(config.engine === 'redis'
            ? { command: ['sh', '-c', 'exec redis-server --requirepass "$REDIS_PASSWORD" --appendonly yes'] }
            : {}),
        },
      ],
    }
  if (service.kind === 'git') {
    const tag = `nkserv/${service.id}:${tagId}`
    return {
      units: [{ ...base, name: service.name, image: tag, volumes: mounts() }],
      builds: [
        {
          url: config.url,
          ref: config.branch,
          root: config.root ?? '.',
          mode: config.mode ?? 'auto',
          dockerfile: config.dockerfile ?? 'Dockerfile',
          tag,
        },
      ],
      web,
    }
  }
  return { units: [{ ...base, name: service.name, image: config.image, command: config.command, volumes: mounts() }], web }
}
