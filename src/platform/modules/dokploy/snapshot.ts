// Remonte les tables de Dokploy en projets, services et comptes, puis en plans de reprise. Logique pure.
import {
  convertApplication,
  convertCompose,
  convertDatabase,
  type DokployEngine,
  type Plan,
  slug,
  unique,
} from '../../../../cli/dokploy/convert.ts'
import { stringify, parse } from 'yaml'

type Any = Record<string, any>
export type Tables = Record<string, Any[]>
export type Runtime = Record<string, { running: number; memoryMb: number; image?: string; units: Record<string, number> }>

export type AccountPlan = {
  id: string
  email: string
  hash?: string
  banned: boolean
  twoFactor: boolean
  /** Propriétaire ou administrateur d'une organisation. */
  manager: boolean
}
export type ServicePlan = Plan & {
  /** Il tournait dans Dokploy : il doit tourner ici aussi. */
  running: boolean
  /** Arrêté par quelqu'un dans Dokploy, et non tombé tout seul. */
  idle?: boolean
  autoDeploy: boolean
  /** Base reprise avec son image et ses fichiers : la copie n'est sûre qu'une fois la base arrêtée. */
  cold?: boolean
  githubId?: string
  registry?: { server: string; username: string; password: string }
  /** Mémoire à donner aux conteneurs d'un fichier Compose suivi dans un dépôt, d'après ce qu'ils occupent. */
  unitMemoryMb?: Record<string, number>
  backup?: { everyHours: number; keep: number; destinationId?: string }
}
/** Tombé depuis, par exemple relancé avant sa base après un retour à Dokploy, un service doit quand même tourner ici. */
export const shouldRun = (plan: Pick<ServicePlan, 'running' | 'idle'>, ranBefore?: boolean) =>
  plan.running || (!!ranBefore && !plan.idle)

export type EnvironmentPlan = { id: string; name: string; isDefault: boolean; services: ServicePlan[] }
export type ProjectPlan = {
  id: string
  name: string
  title: string
  organizationId: string
  /** Compte proposé comme propriétaire. */
  owner: string
  members: string[]
  environments: EnvironmentPlan[]
}

const ENGINES: DokployEngine[] = ['postgres', 'mysql', 'mariadb', 'mongo', 'redis']
/** Images que nkserv fournit lui-même : les autres gardent la leur, avec leurs extensions. */
const OFFICIAL: Record<DokployEngine, RegExp> = {
  postgres: /^(docker\.io\/)?(library\/)?postgres(:|$)/,
  mysql: /^(docker\.io\/)?(library\/)?mysql(:|$)/,
  mariadb: /^(docker\.io\/)?(library\/)?mariadb(:|$)/,
  mongo: /^(docker\.io\/)?(library\/)?mongo(:|$)/,
  redis: /^(docker\.io\/)?(library\/)?redis(:|$)/,
}
const DATA_PATH: Record<DokployEngine, string> = {
  postgres: '/var/lib/postgresql/data',
  mysql: '/var/lib/mysql',
  mariadb: '/var/lib/mysql',
  mongo: '/data/db',
  redis: '/data',
}
const PORT: Record<DokployEngine, number> = { postgres: 5432, mysql: 3306, mariadb: 3306, mongo: 27017, redis: 6379 }

export function readAccounts(tables: Tables): AccountPlan[] {
  const managers = new Set(
    tables.member!.filter((entry) => ['owner', 'admin'].includes(entry.role)).map((entry) => entry.user_id),
  )
  return tables
    .user!.filter((user) => user.email)
    .map((user) => ({
      id: user.id,
      email: String(user.email).trim().toLowerCase(),
      hash: tables.account!.find((entry) => entry.user_id === user.id && /^\$2[aby]\$/.test(entry.password ?? ''))?.password,
      banned: !!user.banned,
      twoFactor: !!user.two_factor_enabled,
      manager: managers.has(user.id),
    }))
}

/** Les comptes qui voient un projet, et celui à qui il revient : son seul membre, sinon le propriétaire de l'organisation. */
export function projectPeople(tables: Tables, project: Any): { owner: string; members: string[] } {
  const inside = tables.member!.filter(
    (entry) => entry.organizationId === project.organizationId || entry.organization_id === project.organizationId,
  )
  const managers = inside.filter((entry) => ['owner', 'admin'].includes(entry.role)).map((entry) => entry.user_id as string)
  const invited = inside
    .filter((entry) => !['owner', 'admin'].includes(entry.role) && (entry.accesedProjects ?? []).includes(project.projectId))
    .map((entry) => entry.user_id as string)
  const organization = tables.organization!.find((entry) => entry.id === project.organizationId)
  const owner = invited.length === 1 ? invited[0]! : (organization?.owner_id ?? managers[0] ?? '')
  return { owner, members: [...new Set([...managers, ...invited])].filter((id) => id && id !== owner) }
}

/** Mémoire donnée au service : la limite de Dokploy, sinon une fois et demie ce qu'il occupe aujourd'hui. */
const roomy = (usedMb: number, least: number) => Math.max(least, Math.ceil((usedMb * 1.5) / 64) * 64)

/** Heures entre deux passages d'un calendrier cron courant. */
export function cronHours(schedule: string): number {
  const [minute = '', hour = '', day = '', , weekday = ''] = schedule.trim().split(/\s+/)
  if (day !== '*' && day) return 720
  if (weekday !== '*' && weekday) return weekday.includes(',') || weekday.includes('-') ? 24 : 168
  const every = /^\*\/(\d+)$/.exec(hour)
  if (every) return Math.max(1, Number(every[1]))
  if (hour === '*' || minute.startsWith('*')) return 1
  return Math.max(1, Math.floor(24 / hour.split(',').length))
}

function rawDatabase(type: DokployEngine, base: Any): Plan {
  const plan = convertDatabase(type, base)
  const mount = (base.mounts ?? []).find((entry: Any) => entry.type === 'volume')
  const user = base.databaseUser
  const password = base.databasePassword
  const env: Record<string, string> = {
    ...(type === 'postgres' ? { POSTGRES_USER: user, POSTGRES_PASSWORD: password, POSTGRES_DB: base.databaseName } : {}),
    ...(type === 'mongo' ? { MONGO_INITDB_ROOT_USERNAME: user, MONGO_INITDB_ROOT_PASSWORD: password } : {}),
    ...(type === 'mysql' || type === 'mariadb'
      ? {
          [`${type.toUpperCase()}_USER`]: user,
          [`${type.toUpperCase()}_PASSWORD`]: password,
          [`${type.toUpperCase()}_DATABASE`]: base.databaseName,
          [`${type.toUpperCase()}_ROOT_PASSWORD`]: base.databaseRootPassword,
        }
      : {}),
  }
  const { memoryMb, cpu } = plan.body
  return {
    ...plan,
    kind: 'image',
    database: undefined,
    body: {
      image: base.dockerImage,
      memoryMb,
      cpu,
      env,
      ...(type === 'redis' ? { command: ['redis-server', '--requirepass', password] } : {}),
      volumes: [{ name: 'data', path: mount?.mountPath ?? DATA_PATH[type], sizeMb: 1024 }],
    },
    data: mount ? [{ volume: 'data', source: { type: 'volume', from: mount.volumeName } }] : [],
    notes: [
      `image particulière ${base.dockerImage} gardée avec ses fichiers et ses identifiants, sur le port ${PORT[type]} ; ses données sont copiées à la bascule`,
    ],
  }
}

const backupOf = (tables: Tables, key: string, id: string) => {
  const found = [...tables.backup!, ...tables.volume_backup!].find((entry) => entry[key] === id && entry.enabled !== false)
  if (!found) return undefined
  const schedule = found.schedule ?? found.cronExpression
  return {
    everyHours: Math.min(720, cronHours(schedule)),
    keep: Math.min(100, Math.max(1, found.keepLatestCount ?? 7)),
    destinationId: found.destinationId as string | undefined,
  }
}

/** Le registre d'une image privée, avec l'accès enregistré dans Dokploy. */
function registryOf(tables: Tables, app: Any): ServicePlan['registry'] {
  const saved = tables.registry!.find((entry) => entry.registryId === app.registryId)
  const source =
    saved ?? (app.password ? { username: app.username, password: app.password, registryUrl: app.registryUrl } : undefined)
  if (!source?.username || !source.password) return undefined
  const first = String(app.dockerImage ?? '').split('/')[0]!
  const fromImage = /[.:]/.test(first) && String(app.dockerImage).includes('/') ? first : 'docker.io'
  const server = String(source.registryUrl || fromImage)
    .replace(/^https?:\/\//, '')
    .split('/')[0]!
    .toLowerCase()
  return { server, username: source.username, password: source.password }
}

/** Sans limite écrite, chaque conteneur d'un fichier Compose reçoit de quoi tenir ce qu'il occupe. */
function sizeCompose(plan: Plan, units: Record<string, number>) {
  if (!plan.body.compose) return
  const file = parse(plan.body.compose)
  for (const [name, service] of Object.entries(file.services as Record<string, Any>))
    if (service.mem_limit === undefined && service.deploy?.resources?.limits?.memory === undefined)
      // Une tâche unique ne tourne plus : ce qu'elle occupe ne se mesure pas.
      service.mem_limit = `${roomy(units[name] ?? 0, service.restart === 'no' ? 512 : 256)}m`
  plan.body.compose = stringify(file, { aliasDuplicateObjects: false, lineWidth: 0 })
}

export function readProjects(tables: Tables, runtime: Runtime): ProjectPlan[] {
  const names = new Set<string>()
  const by = (table: string, key: string, id: string) => (tables[table] ?? []).filter((entry) => entry[key] === id)
  const projects: ProjectPlan[] = []
  for (const project of tables.project!) {
    const environments: EnvironmentPlan[] = []
    const taken = new Set<string>()
    for (const environment of by('environment', 'projectId', project.projectId)) {
      const context = { ...environment, project }
      const services: ServicePlan[] = []
      const add = (plan: Plan, row: Any, key: string, extra: Partial<ServicePlan> = {}) => {
        const now = runtime[row.appName]
        if (row.serverId) {
          const server = tables.server!.find((entry) => entry.serverId === row.serverId)
          plan.blocked = `hébergé sur le serveur distant « ${server?.name ?? '?'} » de Dokploy, hors de portée de cette machine`
        }
        const limited = Number(row.memoryLimit) > 0
        if (plan.kind !== 'compose' && !limited) {
          plan.body.memoryMb = roomy(
            now?.memoryMb ?? 0,
            plan.database?.engine === 'mysql' || plan.database?.engine === 'mongodb' ? 512 : 256,
          )
          if (!(Number(row.cpuLimit) > 0)) plan.body.cpu = 1
        }
        if (plan.kind === 'compose') sizeCompose(plan, now?.units ?? {})
        services.push({
          ...plan,
          running: !!now?.running,
          idle: (row.composeStatus ?? row.applicationStatus) === 'idle',
          autoDeploy: row.autoDeploy !== false,
          backup: backupOf(tables, key, row[key]),
          ...(plan.project
            ? {
                unitMemoryMb: Object.fromEntries(
                  Object.entries(now?.units ?? {}).map(([name, used]) => [name, roomy(used, 256)]),
                ),
              }
            : {}),
          ...extra,
        })
      }
      const mountsOf = (key: string, id: string) => by('mount', key, id)
      for (const type of ENGINES)
        for (const base of by(type, 'environmentId', environment.environmentId)) {
          const key = `${type}Id`
          // Redis nomme cette colonne « password ».
          const row = {
            ...base,
            databasePassword: base.databasePassword ?? base.password,
            databaseRootPassword: base.databaseRootPassword ?? base.rootPassword,
            mounts: mountsOf(key, base[key]),
          }
          const official = OFFICIAL[type].test(String(base.dockerImage))
          add(official ? convertDatabase(type, row) : rawDatabase(type, row), row, key, official ? {} : { cold: true })
        }
      const git = (row: Any) => ({
        gitlab: tables.gitlab!.find((entry) => entry.gitlabId === row.gitlabId),
        gitea: tables.gitea!.find((entry) => entry.giteaId === row.giteaId),
      })
      const routes = (key: string, id: string) => by('domain', key, id).filter((entry) => !entry.previewDeploymentId)
      for (const app of by('application', 'environmentId', environment.environmentId)) {
        const id = app.applicationId
        const row = {
          ...app,
          ...git(app),
          environment: context,
          mounts: mountsOf('applicationId', id),
          domains: routes('applicationId', id),
          redirects: by('redirect', 'applicationId', id),
          security: by('security', 'applicationId', id),
          ports: by('port', 'applicationId', id),
        }
        const plan = convertApplication(row)
        plan.notes = plan.notes.filter((note) => !/registre dans Intégrations|connecter le compte Git/.test(note))
        plan.tasks = by('schedule', 'applicationId', id).map((task) => ({
          name: String(task.name).slice(0, 60),
          schedule: task.cronExpression,
          command: task.command,
          enabled: task.enabled !== false,
        }))
        if (by('schedule', 'applicationId', id).some((task) => task.timezone && task.timezone !== 'UTC'))
          plan.notes.push('tâches planifiées : heures à vérifier, nkserv compte en temps universel')
        // Sans dépôt utilisable, l'image déjà construite par Dokploy sert telle quelle.
        const orphan = plan.kind === 'git' && !!plan.blocked && !app.serverId
        if (orphan) {
          plan.notes.push(
            `${plan.blocked} : l'image construite par Dokploy est gardée ; relier un dépôt pour les prochaines versions`,
          )
          plan.blocked = undefined
          delete plan.body.url
        }
        add(plan, row, 'applicationId', {
          registry: registryOf(tables, app),
          githubId: app.sourceType === 'github' ? app.githubId : undefined,
        })
      }
      for (const stack of by('compose', 'environmentId', environment.environmentId)) {
        const id = stack.composeId
        const row = {
          ...stack,
          ...git(stack),
          environment: context,
          mounts: mountsOf('composeId', id),
          domains: routes('composeId', id),
        }
        const plan = convertCompose(row)
        plan.notes = plan.notes.filter((note) => !note.includes('connecter le compte Git'))
        if (by('schedule', 'composeId', id).length) plan.notes.push('tâches planifiées de ce fichier Compose à recréer')
        add(plan, row, 'composeId', { githubId: stack.sourceType === 'github' ? stack.githubId : undefined })
      }
      for (const base of by('libsql', 'environmentId', environment.environmentId))
        services.push({
          ...convertCompose({ ...base, composeId: base.libsqlId, sourceType: 'raw', composeFile: '' }),
          blocked: 'libsql n’existe pas dans nkserv',
          running: !!runtime[base.appName]?.running,
          autoDeploy: false,
        })
      const used = new Set<string>()
      for (const service of services) service.name = unique(service.name, used)
      environments.push({
        id: environment.environmentId,
        name: environment.isDefault ? 'production' : unique(slug(environment.name), taken),
        isDefault: !!environment.isDefault,
        services,
      })
    }
    if (!environments.some((entry) => entry.isDefault) && environments[0])
      Object.assign(environments[0], { isDefault: true, name: 'production' })
    if (environments.some((entry) => entry.services.length))
      projects.push({
        id: project.projectId,
        name: unique(slug(project.name), names),
        title: project.name,
        organizationId: project.organizationId,
        ...projectPeople(tables, project),
        environments,
      })
  }
  warnAcrossProjects(projects)
  return projects
}

/** Dans Dokploy tous les services se voient ; ici, seulement ceux d'un même environnement. */
function warnAcrossProjects(projects: ProjectPlan[]) {
  const places = projects.flatMap((project) =>
    project.environments.flatMap((environment) => environment.services.map((service) => ({ environment, project, service }))),
  )
  for (const { environment, service } of places) {
    const text = JSON.stringify([service.body.env ?? {}, service.body.compose ?? '', service.files])
    for (const other of places)
      if (other.environment !== environment && other.service.host && text.includes(other.service.host))
        service.notes.push(
          `utilise « ${other.service.name} » du projet « ${other.project.title} » : les projets sont isolés ici, les réunir ou passer par une adresse publique`,
        )
  }
}

/** Ce qu'il faut dire d'un service repris, d'après son état du moment. Un état passager garde ce qui était su. */
export function currentError(known: string | undefined, now: string): string | undefined {
  if (now === 'en marche' || now === 'en veille') return undefined
  return now === 'redémarre en boucle' ? now : known
}
