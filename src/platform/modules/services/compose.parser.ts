import { parseDocument } from 'yaml'
import { decrypt } from '../../core/crypto.ts'
import { type Row } from '../../core/database.ts'
import { badRequest, parseInteger, parseNumber, parseSlug } from '../../core/validation.ts'
import { normalizeCompose } from './compose.compat.ts'
import { parseFilePath } from './service.files.ts'
import { parseEnv, parseImage, parseMountPath, parseRelativePath } from './service.validation.ts'

export type ComposeUnit = {
  name: string
  /** Vide quand l'image est construite depuis le dépôt. */
  image: string
  build?: { context: string; dockerfile: string; target?: string; args: Record<string, string> }
  command?: string[]
  entrypoint?: string[]
  user?: string
  workingDir?: string
  env: Record<string, string>
  cpu: number
  memoryMb: number
  volumes: { name: string; path: string }[]
  /** Fichiers ou dossiers du dépôt à poser dans le conteneur. */
  binds: { from: string; path: string }[]
  dependsOn: string[]
  port?: number
  /** Le port est dans « ports », pas seulement dans « expose ». */
  published: boolean
}

const TOP = ['version', 'name', 'services', 'volumes', 'secrets', 'configs']

const SERVICE = [
  'build',
  'image',
  'command',
  'entrypoint',
  'environment',
  'ports',
  'expose',
  'volumes',
  'secrets',
  'configs',
  'depends_on',
  'restart',
  'user',
  'working_dir',
  'deploy',
  'cpus',
  'mem_limit',
]

const WHY: Record<string, string> = {
  privileged: 'donnerait accès au serveur',
  network_mode: 'le réseau est géré par la plateforme',
  cap_add: 'droits supplémentaires interdits',
  devices: 'accès au matériel interdit',
  env_file: 'seul un fichier .env du même dossier est accepté',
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

const words = (value: unknown, name: string): string[] | undefined =>
  value === undefined || value === null
    ? undefined
    : Array.isArray(value) && value.length <= 100 && value.every((x) => ['string', 'number'].includes(typeof x))
      ? value.map(String)
      : badRequest(`Compose : ${name} invalide`)

export function memory(value: unknown): number {
  const match = /^(\d+(?:\.\d+)?)\s*([kmg]?)b?$/i.exec(String(value))
  if (!match) return badRequest('Compose : mémoire invalide')
  return Math.ceil(
    Number(match[1]) * { '': 1 / 1048576, k: 1 / 1024, m: 1, g: 1024 }[match[2]!.toLowerCase() as '' | 'k' | 'm' | 'g'],
  )
}

const parseUser = (value: unknown) =>
  /^[A-Za-z0-9_][A-Za-z0-9_-]{0,31}(:[A-Za-z0-9_][A-Za-z0-9_-]{0,31})?$/.test(String(value))
    ? String(value)
    : badRequest('Compose : user invalide')

/** Une liste « NOM=valeur » ou un objet. */
function environment(value: unknown, where: string): Record<string, unknown> {
  if (!Array.isArray(value)) return value ? obj(value, where) : {}
  const env: Record<string, unknown> = {}
  for (const entry of value) {
    const separator = String(entry).indexOf('=')
    if (separator < 1) badRequest(`Compose : variable sans valeur dans « ${where} »`)
    env[String(entry).slice(0, separator)] = String(entry).slice(separator + 1)
  }
  return env
}

/** « build: ./api » ou « build: { context, dockerfile } », toujours à l'intérieur du dépôt. */
function parseBuild(value: unknown, name: string): ComposeUnit['build'] {
  if (value === undefined) return undefined
  const options = typeof value === 'string' ? { context: value } : obj(value, `${name}.build`)
  only(options, ['context', 'dockerfile', 'target', 'args'], `${name}.build`)
  const path = (entry: unknown, fallback: string) =>
    parseRelativePath(
      String(entry ?? fallback)
        .replace(/^(\.\/)+/, '')
        .replace(/\/+$/, '') || '.',
      'Compose : build',
    )
  const target = options.target === undefined ? undefined : String(options.target)
  if (target && !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(target)) badRequest('Compose : build.target invalide')
  return {
    context: path(options.context, '.'),
    dockerfile: path(options.dockerfile, 'Dockerfile'),
    target,
    args: parseEnv(environment(options.args, `${name}.build.args`)),
  }
}

/** Le fichier enregistré d'un service. Ses variables ont été contrôlées en même temps que lui. */
export const storedUnits = (service: Row) =>
  readCompose(decrypt(service.config.composeEnc), {
    cpu: 0.25,
    memoryMb: 128,
    variables: service.env_enc ? JSON.parse(decrypt(service.env_enc)) : {},
    repository: !!service.config.composePath,
  })

export type ComposeOptions = {
  cpu: number
  memoryMb: number
  /** Valeurs de `${NOM}` dans le fichier. */
  variables?: Record<string, string>
  /** Fichier lu dans un dépôt : ses « ./fichier:/chemin » désignent d'autres fichiers du dépôt. */
  repository?: boolean
}

export const parseCompose = (text: unknown, options: ComposeOptions): ComposeUnit[] => readCompose(text, options).units

export function readCompose(text: unknown, defaults: ComposeOptions): { units: ComposeUnit[]; ignored: string[] } {
  if (typeof text !== 'string' || text.length > 65536) return badRequest('Compose : fichier de 64 Ko au plus')
  const doc = parseDocument(text, { merge: true, uniqueKeys: true })
  if (doc.errors.length) badRequest(`Compose : ${doc.errors[0]!.message.split('\n')[0]}`)
  let content: unknown
  try {
    // La limite arrête les alias imbriqués qui gonfleraient la mémoire.
    content = doc.toJS({ maxAliasCount: 50 })
  } catch {
    return badRequest('Compose : trop d’alias YAML')
  }
  const { root, ignored } = normalizeCompose(obj(content, 'le fichier'), defaults.variables ?? {})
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
    const binds: ComposeUnit['binds'] = []
    const volumes = list(service.volumes, 'volumes').flatMap((value) => {
      const parts = typeof value === 'string' ? value.split(':') : []
      if (parts.length === 2 && /^\.\.?(\/|$)/.test(parts[0]!)) {
        if (!defaults.repository)
          badRequest(
            `Compose : « ${parts[0]!.slice(0, 80)} » n’existe pas ici, ajouter ce fichier sous « Fichiers » dans l’onglet Général`,
          )
        binds.push({ from: parts[0]!, path: parseFilePath(parts[1]!.replace(/\/+$/, '')) })
        return []
      }
      if (parts.length !== 2 || !Object.hasOwn(declared, parts[0]!))
        badRequest(
          `Compose : volume « ${JSON.stringify(value).slice(0, 80)} » refusé, seuls les volumes nommés et déclarés sont permis`,
        )
      return [{ name: parts[0]!, path: parseMountPath(parts[1]) }]
    })
    for (const kind of ['secrets', 'configs'] as const)
      for (const entry of list(service[kind], kind)) {
        const { source, target, ...rest } = typeof entry === 'string' ? { source: entry } : obj(entry, `${name}.${kind}`)
        only(rest, ['uid', 'gid', 'mode'], `${name}.${kind}`)
        const path = String(target ?? source)
        const from = sharedFile(root[kind], String(source), kind)
        if (!defaults.repository)
          badRequest(`Compose : « ${from} » n’existe pas ici, ajouter ce fichier sous « Fichiers » dans l’onglet Général`)
        const folder = kind === 'secrets' ? '/run/secrets/' : '/'
        binds.push({ from, path: parseFilePath(path.startsWith('/') ? path : folder + path) })
      }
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
      user: service.user === undefined ? undefined : parseUser(service.user),
      workingDir: service.working_dir === undefined ? undefined : parseFilePath(service.working_dir),
      // Le point est courant dans les images Java, par exemple « discovery.type ».
      env: parseEnv(environment(service.environment, name), /^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/),
      cpu: cpu === undefined ? defaults.cpu : parseNumber(Number(cpu), 'cpus', 0.05, 256),
      memoryMb: mem === undefined ? defaults.memoryMb : parseInteger(memory(mem), 'mémoire (Mo)', 32, 1048576),
      volumes,
      binds,
      dependsOn: deps,
      port: ports[0],
      published: list(service.ports, 'ports').length > 0,
    }
  })
  return { units: sortUnits(units), ignored }
}

/** Le fichier du dépôt derrière un secret ou une configuration. */
function sharedFile(declared: unknown, name: string, kind: string): string {
  const all = declared ? obj(declared, kind) : {}
  const entry = Object.hasOwn(all, name) ? obj(all[name], `${kind}.${name}`) : badRequest(`Compose : ${kind}.${name} non déclaré`)
  only(entry, ['file'], `${kind}.${name}`)
  const file = String(entry.file ?? '')
  return !file || /^[/~]/.test(file) ? badRequest(`Compose : ${kind}.${name} doit désigner un fichier du dépôt`) : file
}

/** Le conteneur qui reçoit les visiteurs, si rien n'est choisi : un port 80 publié, sinon un port publié, sinon un port. */
export const frontUnit = (units: ComposeUnit[]): ComposeUnit | undefined => {
  const published = units.filter((unit) => unit.published)
  return published.find((unit) => unit.port === 80) ?? published[0] ?? units.find((unit) => unit.port)
}

export function sortUnits<T extends { name: string; dependsOn: string[] }>(units: T[]): T[] {
  const out: T[] = []
  while (out.length < units.length) {
    const next = units.find((u) => !out.includes(u) && u.dependsOn.every((d) => out.some((o) => o.name === d)))
    out.push(next ?? badRequest('Compose : dépendances circulaires'))
  }
  return out
}
