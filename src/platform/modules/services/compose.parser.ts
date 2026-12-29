import { parseDocument } from 'yaml'
import { badRequest, parseInteger, parseNumber, parseSlug } from '../../core/validation.ts'
import { parseEnv, parseImage, parseMountPath, parseRelativePath } from './service.validation.ts'

export type ComposeUnit = {
  name: string
  /** Vide quand l'image est construite depuis le dépôt. */
  image: string
  build?: { context: string; dockerfile: string }
  command?: string[]
  entrypoint?: string[]
  env: Record<string, string>
  cpu: number
  memoryMb: number
  volumes: { name: string; path: string }[]
  dependsOn: string[]
  port?: number
}

const TOP = ['version', 'name', 'services', 'volumes']

const SERVICE = [
  'build',
  'image',
  'command',
  'entrypoint',
  'environment',
  'ports',
  'expose',
  'volumes',
  'depends_on',
  'restart',
  'deploy',
  'cpus',
  'mem_limit',
]

const WHY: Record<string, string> = {
  privileged: 'donnerait accès au serveur',
  network_mode: 'le réseau est géré par la plateforme',
  networks: 'le réseau est géré par la plateforme',
  cap_add: 'droits supplémentaires interdits',
  devices: 'accès au matériel interdit',
  env_file: 'utiliser environment',
}

const obj = (value: unknown, name: string): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : badRequest(`Compose : ${name} doit être un objet`)

const only = (object: Record<string, unknown>, allowed: string[], where: string) => {
  for (const key of Object.keys(object))
    if (!allowed.includes(key))
      badRequest(`Compose : option « ${key.slice(0, 60)} » refusée dans ${where}${WHY[key] ? ` (${WHY[key]})` : ''}`)
}

const words = (value: unknown, name: string): string[] | undefined => {
  if (value === undefined || value === null) return undefined
  if (typeof value === 'string')
    return value
      .split(/\s+/)
      .filter(Boolean)
      .some((w) => /["'$`\\]/.test(w))
      ? badRequest(`Compose : écrire ${name} sous forme de liste`)
      : value.split(/\s+/).filter(Boolean)
  return Array.isArray(value) && value.length <= 100 && value.every((x) => ['string', 'number'].includes(typeof x))
    ? value.map(String)
    : badRequest(`Compose : ${name} invalide`)
}

export function memory(value: unknown): number {
  const match = /^(\d+(?:\.\d+)?)\s*([kmg]?)b?$/i.exec(String(value))
  if (!match) return badRequest('Compose : mémoire invalide')
  return Math.ceil(
    Number(match[1]) * { '': 1 / 1048576, k: 1 / 1024, m: 1, g: 1024 }[match[2]!.toLowerCase() as '' | 'k' | 'm' | 'g'],
  )
}

/** « build: ./api » ou « build: { context, dockerfile } », toujours à l'intérieur du dépôt. */
function parseBuild(value: unknown, name: string): ComposeUnit['build'] {
  if (value === undefined) return undefined
  const options = typeof value === 'string' ? { context: value } : obj(value, `${name}.build`)
  only(options, ['context', 'dockerfile'], `${name}.build`)
  const path = (entry: unknown, fallback: string) =>
    parseRelativePath(
      String(entry ?? fallback)
        .replace(/^(\.\/)+/, '')
        .replace(/\/+$/, '') || '.',
      'Compose : build',
    )
  return { context: path(options.context, '.'), dockerfile: path(options.dockerfile, 'Dockerfile') }
}

export function parseCompose(text: unknown, defaults: { cpu: number; memoryMb: number }): ComposeUnit[] {
  if (typeof text !== 'string' || text.length > 65536) return badRequest('Compose : fichier de 64 Ko au plus')
  if (/\$\{|\$[A-Za-z_]/.test(text)) badRequest('Compose : variables « $ » non prises en charge, écrire les valeurs')
  const doc = parseDocument(text, { merge: false, uniqueKeys: true })
  if (doc.errors.length) badRequest(`Compose : ${doc.errors[0]!.message.split('\n')[0]}`)
  let root: Record<string, unknown>
  try {
    root = obj(doc.toJS({ maxAliasCount: 0 }), 'le fichier')
  } catch {
    return badRequest('Compose : alias YAML refusés')
  }
  only(root, TOP, 'le fichier')
  const declared = root.volumes === undefined || root.volumes === null ? {} : obj(root.volumes, 'volumes')
  for (const [name, value] of Object.entries(declared)) {
    parseSlug(name, 'Nom de volume')
    if (value !== null && Object.keys(obj(value, `volumes.${name}`)).length)
      badRequest(`Compose : options du volume « ${name} » refusées`)
  }
  const services = Object.entries(obj(root.services, 'services'))
  if (!services.length || services.length > 20) badRequest('Compose : entre 1 et 20 services')
  const names = services.map(([name]) => parseSlug(name, 'Nom de service'))
  const units = services.map(([name, raw]): ComposeUnit => {
    const service = obj(raw, name)
    only(service, SERVICE, `« ${name} »`)
    let env: Record<string, unknown> = {}
    if (Array.isArray(service.environment))
      for (const entry of service.environment) {
        const separator = String(entry).indexOf('=')
        if (separator < 1) badRequest(`Compose : variable sans valeur dans « ${name} »`)
        env[String(entry).slice(0, separator)] = String(entry).slice(separator + 1)
      }
    else if (service.environment) env = obj(service.environment, `${name}.environment`)
    let cpu = service.cpus
    let mem = service.mem_limit
    if (service.deploy !== undefined) {
      const deploy = obj(service.deploy, `${name}.deploy`)
      only(deploy, ['resources'], `${name}.deploy`)
      const resources = obj(deploy.resources, 'resources')
      only(resources, ['limits'], `${name}.deploy.resources`)
      const limits = obj(resources.limits, 'limits')
      only(limits, ['cpus', 'memory'], `${name}.deploy.resources.limits`)
      cpu = limits.cpus ?? cpu
      mem = limits.memory ?? mem
    }
    const list = (value: unknown, option: string): unknown[] =>
      value === undefined || value === null
        ? []
        : Array.isArray(value)
          ? value
          : badRequest(`Compose : ${name}.${option} doit être une liste`)
    const ports = [...list(service.ports, 'ports'), ...list(service.expose, 'expose')].map((port) => {
      const match = /^(?:(?:\d+\.\d+\.\d+\.\d+:)?\d*:)?(\d+)(?:\/tcp)?$/.exec(String(port))
      return match
        ? parseInteger(Number(match[1]), 'Port', 1, 65535)
        : badRequest(`Compose : port « ${String(port).slice(0, 40)} » non pris en charge`)
    })
    const volumes = list(service.volumes, 'volumes').map((value) => {
      const parts = typeof value === 'string' ? value.split(':') : []
      if (parts.length !== 2 || !Object.hasOwn(declared, parts[0]!))
        badRequest(
          `Compose : volume « ${JSON.stringify(value).slice(0, 80)} » refusé, seuls les volumes nommés et déclarés sont permis`,
        )
      return { name: parts[0]!, path: parseMountPath(parts[1]) }
    })
    const deps = Array.isArray(service.depends_on)
      ? service.depends_on.map(String)
      : service.depends_on
        ? Object.keys(obj(service.depends_on, 'depends_on'))
        : []
    if (deps.some((d) => !names.includes(d) || d === name)) badRequest(`Compose : depends_on inconnu dans « ${name} »`)
    const build = parseBuild(service.build, name)
    return {
      name,
      build,
      image: build ? '' : parseImage(service.image),
      command: words(service.command, 'command'),
      entrypoint: words(service.entrypoint, 'entrypoint'),
      env: parseEnv(env),
      cpu: cpu === undefined ? defaults.cpu : parseNumber(Number(cpu), 'cpus', 0.05, 256),
      memoryMb: mem === undefined ? defaults.memoryMb : parseInteger(memory(mem), 'mémoire (Mo)', 32, 1048576),
      volumes,
      dependsOn: deps,
      port: ports[0],
    }
  })
  return sortUnits(units)
}

export function sortUnits<T extends { name: string; dependsOn: string[] }>(units: T[]): T[] {
  const out: T[] = []
  while (out.length < units.length) {
    const next = units.find((u) => !out.includes(u) && u.dependsOn.every((d) => out.some((o) => o.name === d)))
    out.push(next ?? badRequest('Compose : dépendances circulaires'))
  }
  return out
}
