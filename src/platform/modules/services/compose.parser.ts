import { posix } from 'node:path'
import { parseDocument } from 'yaml'
import { APP_CAPABILITIES } from '../../../shared/capabilities.ts'
import { type Healthcheck, type UnitOptions } from '../../../shared/types.ts'
import { decrypt } from '../../core/crypto.ts'
import { type Row } from '../../core/database.ts'
import { badRequest, parseInteger, parseNumber, parseSlug } from '../../core/validation.ts'
import { normalizeCompose } from './compose.compat.ts'
import { parseFilePath } from './service.files.ts'
import { parseEnv, parseImage, parseMountPath, parseRelativePath } from './service.validation.ts'

export type ComposeUnit = UnitOptions & {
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
  /** Fichiers dont le contenu est écrit dans le fichier Compose lui-même. */
  files: { path: string; content: string }[]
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
  'pids_limit',
  'healthcheck',
  'cap_drop',
  'cap_add',
  'read_only',
  'tmpfs',
  'shm_size',
]

const WHY: Record<string, string> = {
  privileged: 'donnerait accès au serveur',
  network_mode: 'le réseau est géré par la plateforme',
  security_opt: 'relâcherait la protection du serveur',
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
function parseBuild(value: unknown, name: string, repository = false): ComposeUnit['build'] {
  if (value === undefined) return undefined
  const options = typeof value === 'string' ? { context: value } : obj(value, `${name}.build`)
  only(options, ['context', 'dockerfile', 'target', 'args'], `${name}.build`)
  const path = (entry: unknown, fallback: string, above = false) => {
    const clean = posix.normalize(String(entry ?? fallback)).replace(/\/+$/, '') || '.'
    // « ../api » depuis un sous-dossier : la limite du dépôt est contrôlée une fois placé dans celui-ci.
    const [up] = above ? /^(\.\.(\/|$))*/.exec(clean)! : ['']
    return up + (clean.length > up.length ? parseRelativePath(clean.slice(up.length), 'Compose : build') : '')
  }
  const target = options.target === undefined ? undefined : String(options.target)
  if (target && !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(target)) badRequest('Compose : build.target invalide')
  return {
    context: path(options.context, '.', repository),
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
    unitMemoryMb: service.config.unitMemoryMb,
    variables: service.env_enc ? JSON.parse(decrypt(service.env_enc)) : {},
    repository: !!service.config.composePath,
  })

export type ComposeOptions = {
  cpu: number
  memoryMb: number
  /** Mémoire des conteneurs sans limite écrite, mesurée là où ils tournaient avant. */
  unitMemoryMb?: Record<string, number>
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
    let pids = service.pids_limit
    if (service.deploy !== undefined) {
      const deploy = obj(service.deploy, `${name}.deploy`)
      only(deploy, ['resources'], `${name}.deploy`)
      const resources = obj(deploy.resources, 'resources')
      only(resources, ['limits'], `${name}.deploy.resources`)
      const limits = obj(resources.limits, 'limits')
      only(limits, ['cpus', 'memory', 'pids'], `${name}.deploy.resources.limits`)
      cpu = limits.cpus ?? cpu
      mem = limits.memory ?? mem
      pids = limits.pids ?? pids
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
    const files: ComposeUnit['files'] = []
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
        const folder = kind === 'secrets' ? '/run/secrets/' : '/'
        const place = parseFilePath(path.startsWith('/') ? path : folder + path)
        const shared = sharedFile(root[kind], String(source), kind)
        if (shared.content !== undefined) {
          files.push({ path: place, content: shared.content })
          continue
        }
        const from = shared.file
        if (!defaults.repository)
          badRequest(`Compose : « ${from} » n’existe pas ici, ajouter ce fichier sous « Fichiers » dans l’onglet Général`)
        binds.push({ from, path: place })
      }
    const deps = Array.isArray(service.depends_on)
      ? service.depends_on.map(String)
      : service.depends_on
        ? Object.keys(obj(service.depends_on, 'depends_on'))
        : []
    if (deps.some((d) => !names.includes(d) || d === name)) badRequest(`Compose : depends_on inconnu dans « ${name} »`)
    const build = parseBuild(service.build, name, defaults.repository)
    const once = isOnce(service, name, services)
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
      memoryMb:
        mem === undefined
          ? Math.max(defaults.unitMemoryMb?.[name] ?? defaults.memoryMb, once ? ONCE_MB : 0)
          : parseInteger(memory(mem), 'mémoire (Mo)', 32, 1048576),
      volumes,
      binds,
      files,
      dependsOn: deps,
      ...(once ? { once } : {}),
      ...waits(service.depends_on, services),
      ...restrictions(service, name, list),
      ...(pids === undefined || Number(pids) <= 0 ? {} : { pids: parseInteger(Number(pids), 'pids', 1, 1048576) }),
      port: ports[0],
      published: list(service.ports, 'ports').length > 0,
    }
  })
  return { units: sortUnits(units), ignored }
}

/** Une migration a besoin de plus que le minimum donné à un conteneur sans limite écrite. */
const ONCE_MB = 512

const conditions = (value: unknown): [string, unknown][] =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.entries(value).map(([unit, entry]) => [unit, (entry as { condition?: unknown } | null)?.condition])
    : []

/** « restart: no », ou un autre conteneur attend qu'il ait fini. Il en faut un qui reste en marche. */
function isOnce(service: Record<string, unknown>, name: string, services: [string, unknown][]): boolean {
  const once = (unit: string, options: any) =>
    options?.restart === 'no' ||
    options?.restart === false ||
    services.some(([, other]) =>
      conditions((other as any)?.depends_on).some(
        ([target, condition]) => target === unit && condition === 'service_completed_successfully',
      ),
    )
  return once(name, service) && services.some(([unit, options]) => !once(unit, options))
}

function waits(dependsOn: unknown, services: [string, unknown][]): Pick<ComposeUnit, 'waitFor'> {
  const checked = (unit: string) => !!healthcheck((services.find(([name]) => name === unit)?.[1] as any)?.healthcheck)
  const waitFor = conditions(dependsOn).flatMap(([unit, condition]): NonNullable<ComposeUnit['waitFor']> =>
    condition === 'service_completed_successfully'
      ? [{ unit, until: 'done' }]
      : condition === 'service_healthy' && checked(unit)
        ? [{ unit, until: 'healthy' }]
        : [],
  )
  return waitFor.length ? { waitFor } : {}
}

/** « 1m30s », « 500ms » ou un nombre de secondes. */
function seconds(value: unknown, fallback: number): number {
  const parts = [...String(value ?? '').matchAll(/(\d+(?:\.\d+)?)(ms|h|m|s|$)/g)]
  if (!parts.length) return fallback
  const total = parts.reduce(
    (sum, [, amount, unit]) => sum + Number(amount) * ({ h: 3600, m: 60, s: 1, ms: 0.001 }[unit!] ?? 1),
    0,
  )
  return Math.min(3600, Math.max(1, total))
}

/** Un contrôle illisible est laissé de côté : il ne sert qu'à savoir quand le conteneur est prêt. */
function healthcheck(value: any): Healthcheck | undefined {
  const test = typeof value?.test === 'string' ? ['CMD-SHELL', value.test] : value?.test
  if (value?.disable || !Array.isArray(test) || !['CMD', 'CMD-SHELL'].includes(test[0]) || test.length < 2) return undefined
  const retries = Number(value.retries ?? 3)
  return {
    test: test.map(String),
    intervalSec: seconds(value.interval, 30),
    timeoutSec: seconds(value.timeout, 30),
    retries: Number.isInteger(retries) && retries > 0 ? Math.min(retries, 100) : 3,
    startSec: value.start_period === undefined ? 0 : seconds(value.start_period, 0),
  }
}

/** Ce qui resserre le conteneur est appliqué ; « cap_add » ne rend que des droits que tout conteneur a déjà ici. */
function restrictions(
  service: Record<string, unknown>,
  name: string,
  list: (value: unknown, option: string) => unknown[],
): UnitOptions {
  const capabilities = (option: string) =>
    list(service[option], option).map((entry) => {
      const capability = String(entry).toUpperCase().replace(/^CAP_/, '')
      return /^[A-Z_]{2,30}$/.test(capability) ? capability : badRequest(`Compose : ${name}.${option} invalide`)
    })
  const capDrop = capabilities('cap_drop')
  const capAdd = capabilities('cap_add')
  const extra = capAdd.find((entry) => !APP_CAPABILITIES.includes(entry))
  if (extra) badRequest(`Compose : « cap_add: ${extra} » refusé dans « ${name} » (droits supplémentaires interdits)`)
  const tmpfs = (typeof service.tmpfs === 'string' ? [service.tmpfs] : list(service.tmpfs, 'tmpfs')).map((entry) => {
    const [path, options = ''] = String(entry).split(':')
    const kept = options.split(',').filter(Boolean)
    if (kept.some((option) => !/^((uid|gid)=\d{1,10}|mode=[0-7]{3,4}|size=\d+[kmg]?|rw|noexec|nosuid|nodev|exec)$/i.test(option)))
      badRequest(`Compose : options de tmpfs refusées dans « ${name} »`)
    return { path: parseFilePath(path!.replace(/\/+$/, '')), options: kept }
  })
  const check = healthcheck(service.healthcheck)
  return {
    ...(check ? { healthcheck: check } : {}),
    ...(capDrop.length ? { capDrop } : {}),
    ...(capAdd.length ? { capAdd } : {}),
    ...(service.read_only === true ? { readOnly: true } : {}),
    ...(tmpfs.length ? { tmpfs } : {}),
    ...(service.shm_size === undefined ? {} : { shmMb: Math.max(1, memory(service.shm_size)) }),
  }
}

/** Ce que contient un secret ou une configuration : un fichier du dépôt, ou un texte écrit sur place. */
function sharedFile(declared: unknown, name: string, kind: string): { file: string; content?: string } {
  const all = declared ? obj(declared, kind) : {}
  const entry = Object.hasOwn(all, name) ? obj(all[name], `${kind}.${name}`) : badRequest(`Compose : ${kind}.${name} non déclaré`)
  only(entry, ['file', 'content'], `${kind}.${name}`)
  if (typeof entry.content === 'string') return { file: '', content: entry.content }
  const file = String(entry.file ?? '')
  return !file || /^[/~]/.test(file) ? badRequest(`Compose : ${kind}.${name} doit désigner un fichier du dépôt`) : { file }
}

/** Bases, caches, files de messages et courrier : ils ne parlent pas HTTP, un visiteur n'a rien à y faire. */
const NOT_WEB = [21, 22, 25, 465, 587, 1433, 1521, 1883, 3306, 5432, 5433, 5672, 6379, 6432, 9042, 9092, 11211, 27017]

/** Le conteneur qui reçoit les visiteurs, si rien n'est choisi : un port 80 publié, sinon un port publié, sinon un port. */
export const frontUnit = (units: ComposeUnit[]): ComposeUnit | undefined => {
  const web = units.filter((unit) => unit.port && !NOT_WEB.includes(unit.port))
  const published = web.filter((unit) => unit.published)
  return published.find((unit) => unit.port === 80) ?? published[0] ?? web[0]
}

export function sortUnits<T extends { name: string; dependsOn: string[] }>(units: T[]): T[] {
  const out: T[] = []
  while (out.length < units.length) {
    const next = units.find((u) => !out.includes(u) && u.dependsOn.every((d) => out.some((o) => o.name === d)))
    out.push(next ?? badRequest('Compose : dépendances circulaires'))
  }
  return out
}
