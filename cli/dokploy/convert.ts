// Traduit ce que Dokploy décrit en ce que nkserv accepte. Rien n'est appelé ici : tout est vérifiable sans serveur.
import { parseEnv } from 'node:util'
import { parse, stringify } from 'yaml'
import { convertRedirects } from './redirects.ts'

type Any = Record<string, any>
/** D'où viennent les fichiers d'un volume, sur le serveur Dokploy. */
export type Source = { type: 'volume' | 'bind'; from: string }
type ConfigFile = { path: string; content: string; unit?: string }
export type Plan = {
  id: string
  name: string
  /** Nom réseau dans Dokploy, que les variables des autres services citent. */
  host: string
  kind: 'image' | 'git' | 'compose' | 'database'
  body: Any
  domains: Any[]
  data: { volume: string; source: Source }[]
  /** Fichiers de configuration saisis dans Dokploy. */
  files: ConfigFile[]
  /** Accès par mot de passe. */
  protection?: { user: string; password: string }
  redirects?: { from: string; to: string; permanent: boolean }[]
  database?: { engine: string; name: string; user: string; passwords: string[] }
  tasks?: { name: string; schedule: string; command: string; enabled: boolean }[]
  notes: string[]
  /** Projet Docker Compose dont les volumes sont à chercher sur le serveur. */
  project?: string
  /** Le dépôt a pu être lu par nkserv : ses volumes existent. */
  read?: boolean
  /** Données laissées de côté : le service existait déjà. */
  kept?: boolean
  /** Raison pour laquelle le service ne peut pas être repris. */
  blocked?: string
}

export const slug = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 32)
    .replace(/^-+|-+$/g, '') || 'sans-nom'

/** Un nom libre parmi ceux déjà donnés. */
export function unique(name: string, taken: Set<string>): string {
  let free = name
  for (let n = 2; taken.has(free); n++) free = `${name.slice(0, 32 - String(n).length - 1).replace(/-+$/, '')}-${n}`
  taken.add(free)
  return free
}

/** Les variables, avec les références `${{project.X}}`, `${{environment.X}}` et `${{X}}` de Dokploy remplacées. */
export function resolveEnv(service: Any, notes: string[]): Record<string, string> {
  const read = (text: unknown) => parseEnv(String(text ?? '')) as Record<string, string>
  const own = read(service.env)
  const project = read(service.environment?.project?.env)
  const environment = read(service.environment?.env)
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(own)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(key)) {
      notes.push(`variable « ${key} » ignorée : nom non accepté`)
      continue
    }
    out[key] = value.replace(/\$\{\{(?:(project|environment|vault)\.)?(.*?)\}\}/g, (whole, scope, name) => {
      const found = scope === 'vault' ? undefined : { project, environment }[scope as 'project' | 'environment']?.[name]
      const result = scope ? found : own[name]
      if (result === undefined) notes.push(`variable ${key} : référence ${whole} introuvable, à compléter`)
      return result ?? ''
    })
  }
  return out
}

/** Dokploy note la mémoire en octets et le processeur en milliardièmes de cœur. */
function resources(service: Any, memoryMb: number) {
  const bytes = Number(service.memoryLimit)
  const cpus = Number(service.cpuLimit)
  return {
    memoryMb: bytes > 0 ? Math.max(32, Math.ceil(bytes / 1048576)) : memoryMb,
    cpu: cpus > 0 ? Math.max(0.05, Math.round(cpus / 1e7) / 100) : 0.5,
  }
}

const FORBIDDEN_PATH = /^\/(proc|sys|dev|etc)(\/|$)/

function mounts(service: Any, notes: string[]) {
  const volumes: { name: string; path: string; sizeMb: number }[] = []
  const data: Plan['data'] = []
  const files: ConfigFile[] = []
  const taken = new Set<string>()
  for (const mount of service.mounts ?? []) {
    const path = String(mount.mountPath)
    if (mount.type === 'file') {
      files.push({ path, content: String(mount.content ?? '') })
      continue
    }
    if (FORBIDDEN_PATH.test(path) || !/^\/[A-Za-z0-9._/-]+$/.test(path)) {
      notes.push(`volume ${path} non repris : chemin refusé par nkserv`)
      continue
    }
    const from = String(mount.type === 'bind' ? mount.hostPath : mount.volumeName)
    const name = unique(slug(mount.type === 'bind' ? path : from.replace(`${service.appName}-`, '')), taken)
    if (mount.type === 'bind') notes.push(`dossier du serveur ${from} repris comme volume « ${name} »`)
    volumes.push({ name, path, sizeMb: 1024 })
    data.push({ volume: name, source: { type: mount.type, from } })
  }
  return { volumes, data, files }
}

function domains(service: Any, notes: string[]): Any[] {
  const kept: Any[] = []
  for (const domain of service.domains ?? []) {
    if (domain.enabled === false) continue
    const generated = /\.(traefik\.me|sslip\.io)$/.test(domain.host)
    if (generated) notes.push(`adresse ${domain.host} propre à Dokploy : une nouvelle est générée`)
    if (domain.middlewares?.length || domain.forwardAuthEnabled) notes.push(`domaine ${domain.host} : middlewares non repris`)
    kept.push({
      ...(generated ? { generate: true } : { hostname: domain.host }),
      port: domain.port ?? undefined,
      path: domain.path || '/',
      internalPath: domain.internalPath || '/',
      stripPath: !!domain.stripPath,
      https: !!domain.https,
      ...(domain.serviceName ? { unit: domain.serviceName } : {}),
    })
  }
  return kept
}

/** Découpe une commande comme le ferait un shell, sans rien interpréter d'autre que les guillemets. */
export function words(command: string): string[] {
  const out: string[] = []
  for (const match of command.matchAll(/(?:"((?:\\.|[^"\\])*)"|'([^']*)'|((?:\\.|[^\s"'\\])+))(\s+|$)?/g)) {
    const part = match[2] ?? (match[1] ?? match[3] ?? '').replace(/\\(.)/g, '$1')
    if (match.index === 0 || /\s$/.test(command.slice(0, match.index))) out.push(part)
    else out[out.length - 1] += part
  }
  return out
}

/** Adresse https du dépôt, telle que nkserv l'attend. */
export function repository(service: Any): { url?: string; branch?: string; root?: string } {
  const at = (base: string, path?: string) =>
    path ? `${base.replace(/\/$/, '')}/${path.replace(/^\/|\.git$/g, '')}.git` : undefined
  switch (service.sourceType) {
    case 'github':
      return {
        url: service.repository && at('https://github.com', `${service.owner}/${service.repository}`),
        branch: service.branch,
        root: service.buildPath,
      }
    case 'gitlab':
      return {
        url: at(service.gitlab?.gitlabUrl ?? 'https://gitlab.com', service.gitlabPathNamespace),
        branch: service.gitlabBranch,
        root: service.gitlabBuildPath,
      }
    case 'gitea':
      return {
        url:
          service.giteaRepository &&
          at(service.gitea?.giteaUrl ?? 'https://gitea.com', `${service.giteaOwner}/${service.giteaRepository}`),
        branch: service.giteaBranch,
        root: service.giteaBuildPath,
      }
    case 'bitbucket':
      return {
        url:
          service.bitbucketRepository &&
          at(
            'https://bitbucket.org',
            `${service.bitbucketOwner}/${service.bitbucketRepositorySlug || service.bitbucketRepository}`,
          ),
        branch: service.bitbucketBranch,
        root: service.bitbucketBuildPath,
      }
    case 'git': {
      const url = String(service.customGitUrl ?? '')
      const ssh = /^(?:ssh:\/\/)?git@([^:/]+)(?::\d+\/|[:/])(.+)$/.exec(url)
      return {
        url: ssh ? at(`https://${ssh[1]}`, ssh[2]) : url.startsWith('https://') ? url : undefined,
        branch: service.customGitBranch,
        root: service.customGitBuildPath,
      }
    }
  }
  return {}
}

const start = (service: Any, id: string, kind: Plan['kind']): Plan => ({
  id,
  name: slug(service.name),
  host: service.appName,
  kind,
  body: {},
  domains: [],
  data: [],
  files: [],
  notes: [],
})

export function convertApplication(app: Any): Plan {
  const image = app.sourceType === 'docker'
  const plan = start(app, app.applicationId, image ? 'image' : 'git')
  const { notes } = plan
  const { volumes, data, files } = mounts(app, notes)
  plan.data = data
  plan.files = files
  plan.domains = domains(app, notes)
  const port = plan.domains[0]?.port ?? app.ports?.[0]?.targetPort
  plan.body = { ...resources(app, 256), env: resolveEnv(app, notes), volumes, ...(port ? { port } : {}) }
  if (image) {
    if (!app.dockerImage) plan.blocked = 'aucune image choisie dans Dokploy'
    plan.body.image = app.dockerImage
    const command = [...(app.command ? words(app.command) : []), ...(app.args ?? [])]
    if (command.length) {
      plan.body.command = command
      notes.push('commande de démarrage à vérifier : elle remplace celle de l’image, sans changer son point d’entrée')
    }
    if (app.password || app.registryId) notes.push('image privée : enregistrer le registre dans Intégrations avant de déployer')
  } else {
    const { url, branch, root } = repository(app)
    if (!url)
      plan.blocked = app.sourceType === 'drop' ? 'code envoyé par fichier, sans dépôt Git' : 'aucun dépôt https utilisable'
    const known = { dockerfile: 'dockerfile', static: 'static' }[app.buildType as string]
    Object.assign(plan.body, {
      url,
      branch: branch || 'main',
      root: String(root ?? '').replace(/^\/+|\/+$/g, '') || '.',
      mode: known ?? 'auto',
      ...(app.dockerfile ? { dockerfile: String(app.dockerfile).replace(/^(\.?\/)+/, '') } : {}),
    })
    if (!known) notes.push(`construction ${app.buildType} : nkserv détecte le langage lui-même, vérifier le premier déploiement`)
    if (app.sourceType !== 'git' || app.customGitSSHKeyId || /git@/.test(app.customGitUrl ?? ''))
      notes.push('si le dépôt est privé : connecter le compte Git, puis choisir le dépôt dans le service')
    if (app.buildArgs || app.buildSecrets) notes.push('arguments de construction non repris : les ajouter aux variables')
    if (app.publishDirectory && known === 'static') notes.push(`dossier publié : ${app.publishDirectory}`)
  }
  if (app.replicas > 1) notes.push(`${app.replicas} instances dans Dokploy, une seule ici`)
  if (app.redirects?.length) {
    const hosts = (app.domains ?? []).filter((domain: Any) => domain.enabled !== false).map((domain: Any) => domain.host)
    const { redirects, left } = convertRedirects(app.redirects, hosts)
    if (redirects.length) plan.redirects = redirects
    for (const regex of left)
      notes.push(`redirection « ${regex} » non reprise : la refaire dans Domaines (chemins, ou adresse principale)`)
  }
  const [access, ...others] = (app.security ?? []) as Any[]
  if (access) {
    plan.protection = { user: access.username, password: access.password }
    if (others.length) notes.push(`accès par mot de passe : seul « ${access.username} » est repris`)
  }
  if (app.ports?.length) notes.push('ports publiés sur le serveur non repris : seuls les domaines donnent accès')
  return plan
}

const ENGINE = { postgres: 'postgres', mysql: 'mysql', mariadb: 'mariadb', mongo: 'mongodb', redis: 'redis' }
/** Versions que nkserv propose, de la plus récente à la plus ancienne. */
const VERSIONS: Record<string, string[]> = {
  postgres: ['18', '17', '16', '15'],
  mysql: ['8.4', '8.0'],
  mariadb: ['11.8', '11.4', '10.11'],
  mongodb: ['8', '7'],
  redis: ['8', '7'],
}

/** La même version, sinon la suivante : un export se relit dans une version plus récente, rarement l'inverse. */
export function closestVersion(engine: string, image: unknown): string {
  const versions = VERSIONS[engine]!
  const tag = /:v?(\d+(?:\.\d+)?)/.exec(String(image ?? ''))?.[1]
  if (!tag) return versions[0]!
  const same = versions.find((version) => version === tag || tag.startsWith(`${version}.`) || version.startsWith(`${tag}.`))
  return same ?? versions.findLast((version) => version.localeCompare(tag, 'en', { numeric: true }) > 0) ?? versions[0]!
}

export type DokployEngine = keyof typeof ENGINE

export function convertDatabase(type: DokployEngine, base: Any): Plan {
  const plan = start(base, base[`${type}Id`], 'database')
  const engine = ENGINE[type]
  const version = closestVersion(engine, base.dockerImage)
  plan.body = { engine, version, ...resources(base, engine === 'mysql' || engine === 'mongodb' ? 512 : 256), volumeSizeMb: 1024 }
  plan.database = {
    engine,
    name: base.databaseName ?? '',
    user: base.databaseUser ?? '',
    passwords: [base.databasePassword, base.databaseRootPassword].filter(Boolean),
  }
  const main = (base.mounts ?? []).find((mount: Any) => mount.type === 'volume')
  // Sert à mesurer la place : le contenu passe par un export, jamais par les fichiers de la base.
  if (main) plan.data = [{ volume: 'data', source: { type: 'volume', from: main.volumeName } }]
  plan.notes.push(`${base.dockerImage} devient ${engine} ${version}`)
  if (base.externalPort) plan.notes.push(`port externe ${base.externalPort} non repris : la base n’est joignable que du projet`)
  if (String(base.env ?? '').trim()) plan.notes.push('variables propres à la base non reprises')
  return plan
}

/** `${NOM}`, `${NOM:-défaut}` et `$$`, comme Docker Compose. */
function interpolate(value: string, env: Record<string, string>, notes: string[]): string {
  return value.replace(
    /\$\$|\$\{([A-Za-z_]\w*)(?:(:?[-?])([^}]*))?\}|\$([A-Za-z_]\w*)/g,
    (whole, name, operator, fallback, bare) => {
      if (whole === '$$') return '$'
      const key = name ?? bare
      const found = env[key]
      if (found !== undefined && !(operator?.startsWith(':') && !found)) return found
      if (operator?.endsWith('-')) return fallback
      notes.push(`variable ${key} absente de Dokploy, remplacée par du vide`)
      return ''
    },
  )
}

const deep = (value: unknown, change: (text: string) => string): unknown =>
  typeof value === 'string'
    ? change(value)
    : Array.isArray(value)
      ? value.map((entry) => deep(entry, change))
      : value && typeof value === 'object'
        ? Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, deep(entry, change)]))
        : value

/** Sans effet sur ce que fait l'application, ou assuré par nkserv. */
const DROPPED = ['networks', 'container_name', 'labels', 'logging', 'hostname', 'stdin_open', 'tty', 'pull_policy']

/** Les fichiers saisis dans Dokploy que désigne `from`, un fichier ou un dossier de « files ». */
function configFiles(compose: Any, from: string, path: string, unit: string): ConfigFile[] {
  return (compose.mounts ?? []).flatMap((mount: Any) => {
    const file = String(mount.filePath ?? '').replace(/^[./]+/, '')
    if (mount.type !== 'file' || !file) return []
    const content = String(mount.content ?? '')
    if (file === from) return [{ path, content, unit }]
    if (from && !file.startsWith(`${from}/`)) return []
    return [{ path: `${path.replace(/\/$/, '')}/${from ? file.slice(from.length + 1) : file}`, content, unit }]
  })
}

export function convertCompose(compose: Any): Plan {
  const plan = start(compose, compose.composeId, 'compose')
  const { notes } = plan
  plan.domains = domains(compose, notes)
  if (compose.sourceType !== 'raw') {
    const { url, branch } = repository(compose)
    if (!url) plan.blocked = 'aucun dépôt https utilisable'
    plan.body = {
      url,
      branch: branch || 'main',
      composePath: String(compose.composePath || 'docker-compose.yml').replace(/^(\.?\/)+/, ''),
      env: resolveEnv(compose, notes),
    }
    // Ses volumes ne sont connus qu'une fois le dépôt lu.
    plan.project = compose.appName
    notes.push('si le dépôt est privé : connecter le compte Git, puis choisir le dépôt dans le service')
    return plan
  }
  let file: Any
  try {
    file = parse(String(compose.composeFile ?? ''))
  } catch (error) {
    plan.blocked = `fichier illisible : ${(error as Error).message.split('\n')[0]}`
    return plan
  }
  if (!file?.services) {
    plan.blocked = 'fichier Compose vide'
    return plan
  }
  const env = resolveEnv(compose, notes)
  file = deep(file, (text) => interpolate(text, env, notes)) as Any
  const declared: Record<string, null> = {}
  const named = new Set<string>()
  const removed = new Set<string>()
  const services: Any = {}
  for (const [name, raw] of Object.entries(file.services as Record<string, Any>)) {
    const service = { ...raw }
    for (const key of DROPPED)
      if (key in service) {
        delete service[key]
        removed.add(key)
      }
    if (service.env_file) {
      // Dokploy écrit ses variables dans le fichier .env du projet.
      const own = Array.isArray(service.environment)
        ? Object.fromEntries(
            service.environment.map((entry: string) => [entry.split('=')[0], entry.slice(entry.indexOf('=') + 1)]),
          )
        : (service.environment ?? {})
      service.environment = { ...env, ...own }
      delete service.env_file
    } else if (Array.isArray(service.environment))
      // « NOM » seul reprend la valeur du projet.
      service.environment = service.environment.map((entry: unknown) =>
        String(entry).includes('=') ? entry : `${entry}=${env[String(entry)] ?? ''}`,
      )
    for (const key of ['command', 'entrypoint']) if (typeof service[key] === 'string') service[key] = words(service[key])
    if (Array.isArray(service.volumes))
      service.volumes = service.volumes.flatMap((entry: unknown) => {
        const volume = entry as Any
        const [from, path] =
          typeof entry === 'string' ? entry.split(':') : [volume.source as string | undefined, volume.target as string]
        if (!from || !path) {
          notes.push(`« ${name} » : volume anonyme non repris`)
          return []
        }
        const bind = /^[./~]/.test(from)
        // Les fichiers saisis dans Dokploy sont rangés à côté du code, dans « files ».
        const inFiles = /^(?:\.\.\/files|\/etc\/dokploy\/compose\/[^/]+\/files)(?:\/(.*?))?\/?$/.exec(from)
        if (inFiles) {
          const kept = configFiles(compose, inFiles[1] ?? '', path, name)
          if (kept.length) {
            plan.files.push(...kept)
            return []
          }
        }
        if (from === '/var/run/docker.sock') {
          plan.blocked = `« ${name} » demande l’accès à Docker, refusé par nkserv`
          return []
        }
        const key = slug(from)
        if (!(key in declared)) {
          declared[key] = null
          if (bind)
            notes.push(`« ${name} » : dossier ${from} repris comme volume « ${key} » (un simple fichier ne peut pas l’être)`)
          const options = file.volumes?.[from]
          const root = `/etc/dokploy/compose/${compose.appName}/code`
          plan.data.push({
            volume: key,
            source: bind
              ? { type: 'bind', from: from.startsWith('/') ? from : new URL(from, `file://${root}/`).pathname }
              : { type: 'volume', from: options?.name ?? (options?.external ? from : `${compose.appName}_${from}`) },
          })
        }
        named.add(key)
        return [`${key}:${path}`]
      })
    services[name] = service
  }
  if (removed.size) notes.push(`options retirées du fichier : ${[...removed].join(', ')}`)
  const shared = Object.fromEntries(['configs', 'secrets'].flatMap((key) => (file[key] ? [[key, file[key]]] : [])))
  plan.body = {
    compose: stringify(
      {
        // Les variables sont déjà remplacées : un « $ » qui reste est à garder tel quel.
        ...(deep({ services, ...shared }, (text) => text.replaceAll('$', '$$$$')) as Any),
        ...(named.size ? { volumes: declared } : {}),
      },
      { aliasDuplicateObjects: false, lineWidth: 0 },
    ),
    volumeSizeMb: 1024,
  }
  return plan
}

/** Le nom, et pour une base l'adresse complète, sous lesquels un service de Dokploy est joignable dans nkserv. */
export type Target = { host: string; name: string; connection?: string; database?: Plan['database'] }

/** Remplace dans un texte les adresses de Dokploy par celles de nkserv. */
export function rewrite(text: string, targets: Target[]): string {
  let out = text
  // Le plus long d'abord : un nom peut commencer par un autre.
  for (const target of targets.toSorted((a, b) => b.host.length - a.host.length)) {
    if (!target.host || !out.includes(target.host)) continue
    if (target.connection && target.database) {
      const link = new URL(target.connection)
      const { engine, name } = target.database
      const host = target.host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const address = new RegExp(`//(?:([^@/\\s]*)@)?${host}(?::\\d+)?(?:/([^?\\s"']*))?(\\?[^\\s"']*)?`, 'g')
      out = out.replace(address, (_whole, credentials, path, query) => {
        const login = credentials === undefined ? '' : `${link.username}:${link.password}@`
        // MongoDB garde le nom de ses bases ; ailleurs, nkserv n'en a qu'une, « app ».
        const base = path !== undefined && ['postgres', 'mysql', 'mariadb'].includes(engine) && path === name ? 'app' : path
        let search = query ?? ''
        if (engine === 'mongodb' && login && !/authSource=/.test(search)) search += `${search ? '&' : '?'}authSource=admin`
        return `//${login}${target.name}:${link.port}${base === undefined ? (search ? '/' : '') : `/${base}`}${search}`
      })
    }
    out = out.replaceAll(target.host, target.name)
  }
  return out
}

/** Comme `rewrite`, et adapte aussi les identifiants donnés dans des variables séparées. */
export function rewriteEnv(env: Record<string, string>, targets: Target[]): { env: Record<string, string>; changed: string[] } {
  const out: Record<string, string> = {}
  const bases = targets.filter(
    (target) => target.connection && Object.values(env).some((value) => value.split(':')[0] === target.host),
  )
  for (const [key, value] of Object.entries(env)) {
    out[key] = rewrite(value, targets)
    // Avec deux bases citées, rien ne dit à laquelle appartient un mot de passe : la valeur exacte tranche.
    for (const { connection, database } of bases) {
      if (!database || !value) continue
      const link = new URL(connection!)
      if (database.passwords.includes(value)) out[key] = decodeURIComponent(link.password)
      else if (value === database.user && /USER/i.test(key)) out[key] = link.username
      else if (value === database.name && /DB|DATABASE|NAME|SCHEMA/i.test(key) && database.engine !== 'mongodb') out[key] = 'app'
    }
  }
  return { env: out, changed: Object.keys(env).filter((key) => env[key] !== out[key]) }
}
