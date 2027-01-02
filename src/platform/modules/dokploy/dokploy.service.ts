// Reprise complète d'un Dokploy voisin, menée depuis l'administration : préparer, basculer, revenir, puis supprimer.
// Chaque étape est enregistrée : une coupure se reprend où elle s'est arrêtée, et Dokploy reste intact jusqu'à son retrait.
import type { FastifyInstance } from 'fastify'
import { setTimeout as sleep } from 'node:timers/promises'
import { rewrite, rewriteEnv, type Target } from '../../../../cli/dokploy/convert.ts'
import { addExtras, type Writer } from '../../../../cli/dokploy/migrate.ts'
import type { Limits } from '../../../shared/types.ts'
import { config } from '../../core/config.ts'
import { decrypt, encrypt, randomToken, sha256 } from '../../core/crypto.ts'
import { queryMany, queryOne, type Row, transaction } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { badRequest } from '../../core/validation.ts'
import { createPasswordLink } from '../auth/recovery.service.ts'
import { hashPassword } from '../auth/password.ts'
import { parseCertificate } from '../domains/certificate.ts'
import { insertProject } from '../environments/environments.service.ts'
import { installationLogin, moveWebhook, type OwnApp, readOwnApp } from '../git/github-app.service.ts'
import { reachableFromInternet } from '../git/github-manifest.ts'
import { overflows } from '../billing/plans.service.ts'
import { applyLimitsToServers } from '../quotas/apply-limits.ts'
import { raiseOverrides } from '../quotas/raise-limits.ts'
import { cancelDeployment } from '../deployments/deployment.service.ts'
import { getUser, mergeLimits } from '../quotas/quotas.service.ts'
import { callAgent, isServerOnline } from '../servers/agent-hub.ts'
import { LOCAL_SERVER } from '../servers/apps-domain.ts'
import { configureProxy, setProxy } from '../settings/address.service.ts'
import { serviceView } from '../services/service.view.ts'
import {
  type AccountPlan,
  type ProjectPlan,
  readAccounts,
  readProjects,
  type Runtime,
  type ServicePlan,
  currentError,
  shouldRun,
  type Tables,
} from './snapshot.ts'

const KEY = 'dokploy'
type Phase = 'neuf' | 'préparé' | 'basculé' | 'supprimé'
type Status = 'attente' | 'en cours' | 'repris' | 'échec' | 'non repris'
type Item = {
  id: string
  host: string
  name: string
  kind: string
  project: string
  status: Status
  serviceId?: string
  running: boolean
  notes: string[]
  error?: string
  /** Volumes de Dokploy dont la copie finale est vérifiée. */
  copied: string[]
}
type State = {
  phase: Phase
  /** Gardés : une reprise relancée ne change pas les propriétaires choisis. */
  choices: Choices
  /** Compte Dokploy → compte nkserv. */
  accounts: Record<string, string>
  projects: Record<string, string>
  items: Record<string, Item>
  webhooks: Record<string, string>
  /** Limites d'avant la reprise, par compte nkserv : elle les élargit, le temps de finir. */
  limits: Record<string, Record<string, number>>
  invitations: { email: string; link: string }[]
  switchedAt?: string
  archive?: string
  left?: string[]
}
export type Choices = {
  planId?: string
  /** Projet Dokploy → compte Dokploy qui en devient propriétaire. */
  owners?: Record<string, string>
  /** Comptes Dokploy qui deviennent administrateurs. */
  admins?: string[]
}

let state: State = fresh()
let job: { name: string; step: string; error?: string; running: boolean; stopping?: number } | null = null
const journal: { at: string; line: string }[] = []

function fresh(): State {
  return { phase: 'neuf', choices: {}, accounts: {}, projects: {}, items: {}, webhooks: {}, limits: {}, invitations: [] }
}

export const dokployBusy = () => !!job?.running

const PREPARE = 'Reprise'
const REPAIR = 'Réparation'
const checkStop = () => {
  if (job?.stopping) throw new Error('Arrêtée à votre demande. « Réessayer » continue où elle en était.')
}

/** Seule la reprise s'arrête : elle ne touche pas à Dokploy. Une bascule coupée au milieu laisserait les sites éteints. */
export async function stopPrepare() {
  if (!job?.running || job.name !== PREPARE) badRequest('Aucune reprise en cours')
  job!.stopping ??= Date.now()
  say('Arrêt demandé : fin de l’étape en cours')
  // Une base neuve est prête en quelques secondes ; coupée pendant qu'elle se prépare, elle ne démarrerait plus jamais.
  const busy = Object.values(state.items).flatMap((item) =>
    item.status === 'en cours' && item.serviceId && !ENGINES.includes(item.kind) ? [item.serviceId] : [],
  )
  for (const deployment of await queryMany(
    "SELECT * FROM deployments WHERE service_id = ANY($1) AND status IN ('queued','building','deploying')",
    [busy],
  ))
    await cancelDeployment(deployment)
}

const say = (line: string) => {
  if (job) job.step = line
  journal.push({ at: new Date().toISOString(), line })
  if (journal.length > 400) journal.shift()
}

export async function loadDokploy() {
  const row = await queryOne('SELECT value_enc FROM platform_settings WHERE key = $1', [KEY])
  if (row) {
    const saved: State = JSON.parse(decrypt(row.value_enc))
    // Avant la 0.1.3, rien ne notait les limites élargies par la reprise : ces comptes reviendront à leur offre.
    saved.limits ??= Object.fromEntries(Object.values(saved.accounts).map((id) => [id, {}]))
    state = { ...fresh(), ...saved }
  }
  // Une reprise coupée par un redémarrage n'est pas finie : elle repartira de cet élément.
  for (const item of Object.values(state.items))
    if (item.status === 'en cours') Object.assign(item, { status: 'échec', error: 'interrompu : relancer la reprise' })
}

const save = () =>
  queryMany('INSERT INTO platform_settings(key, value_enc) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value_enc = $2', [
    KEY,
    encrypt(JSON.stringify(state)),
  ])

async function server(): Promise<string> {
  const row = await queryOne('SELECT id FROM servers WHERE name = $1', [LOCAL_SERVER])
  if (!row || !isServerOnline(row.id)) throw new HttpError(503, 'L’agent de ce serveur est déconnecté')
  return row.id
}
const agent = async <T = any>(method: string, params: unknown = {}, event?: (data: any) => void) =>
  callAgent<T>(await server(), method, params, event).done

async function readSource() {
  const tables: Tables = {}
  const { runtime } = await agent<{ runtime: Runtime }>('dokployRead', {}, ({ table, rows }) =>
    (tables[table] ??= []).push(...rows),
  )
  // Une table vide n'envoie rien.
  const complete = new Proxy(tables, { get: (target, key: string) => target[key] ?? [] })
  return { tables: complete, runtime, accounts: readAccounts(complete), projects: readProjects(complete, runtime) }
}
type Source = Awaited<ReturnType<typeof readSource>>
const servicesOf = (project: ProjectPlan) => project.environments.flatMap((environment) => environment.services)

// --- Ce que montre l'écran

/** Lecture seule : rien n'est créé, ni dans Dokploy ni ici. */
export async function overview() {
  const source = await agent<{ present: boolean; readable: boolean; stopped: boolean }>('dokployState')
  if (!job?.running) await refreshErrors()
  return {
    ...source,
    phase: state.phase,
    job,
    items: Object.values(state.items),
    invitations: state.invitations,
    archive: state.archive,
    left: state.left ?? [],
    journal: journal.slice(-60),
    interfaceUrl: config.publicUrl,
  }
}

/** L'état d'aujourd'hui, pas celui de la bascule : un service réparé ou tombé depuis se voit ici. */
async function refreshErrors() {
  if (state.phase !== 'basculé') return
  const items = Object.values(state.items).filter((item) => item.status === 'repris' && item.serviceId)
  const services = await queryMany(
    `SELECT s.*, p.server_id, EXISTS (SELECT 1 FROM deployments d WHERE d.service_id = s.id AND d.status IN ('queued','building','deploying')) AS busy
    FROM services s JOIN projects p ON p.id = s.project_id WHERE s.id = ANY($1)`,
    [items.map((item) => item.serviceId)],
  )
  let changed = false
  for (const item of items) {
    const service = services.find((entry) => entry.id === item.serviceId)
    if (!service) continue
    const error = currentError(item.error, serviceView(service, service.server_id).state)
    changed ||= error !== item.error
    item.error = error
  }
  if (changed) await save()
}

export async function analyse() {
  const { accounts, projects, tables } = await readSource()
  const emails = accounts.map((account) => account.email)
  const existing = new Set((await queryMany('SELECT email FROM users WHERE email = ANY($1)', [emails])).map((user) => user.email))
  return {
    accounts: accounts.map(({ hash, ...account }) => ({ ...account, password: !!hash, exists: existing.has(account.email) })),
    projects: projects.map((project) => ({
      id: project.id,
      title: project.title,
      owner: project.owner,
      members: project.members,
      services: servicesOf(project).map(({ id, name, kind, running, blocked, notes, database }) => ({
        id,
        name,
        kind: database?.engine ?? kind,
        running,
        blocked,
        notes: [...new Set(notes)],
      })),
    })),
    github: tables.github!.filter((entry) => entry.githubInstallationId).map(appName),
  }
}

// --- Une seule tâche à la fois

function launch(name: string, work: () => Promise<void>) {
  if (job?.running) throw new HttpError(409, `« ${job.name} » est en cours`)
  const current = (job = { name, step: 'Lecture de Dokploy', running: true } as NonNullable<typeof job>)
  void work()
    .catch((error) => {
      current.error = (error as Error).message
      say(`Arrêté : ${current.error}`)
    })
    .finally(async () => {
      current.running = false
      await save().catch((error) => console.error('dokploy :', error.message))
    })
}

// --- Parler à l'API au nom d'un compte : mêmes contrôles que pour une création à la main

async function withWriter<T>(app: FastifyInstance, userId: string, work: (nkserv: Writer) => Promise<T>): Promise<T> {
  const token = `nks_${randomToken()}`
  const { id } = (await queryOne(
    "INSERT INTO api_tokens(user_id, name, token_hash, scope, expires_at) VALUES ($1,'Reprise Dokploy',$2,'write', now() + interval '1 day') RETURNING id",
    [userId, sha256(token)],
  ))!
  const send: Writer['send'] = async (method, path, body) => {
    const response = await app.inject({
      method: method as 'GET',
      url: `/api${path}`,
      headers: { authorization: `Bearer ${token}`, host: new URL(config.publicUrl).host },
      ...(body === undefined ? {} : { payload: body as object }),
    })
    const answer = response.json()
    if (response.statusCode >= 300) throw new Error(answer.error ?? `réponse ${response.statusCode}`)
    return answer
  }
  try {
    return await work({ send })
  } finally {
    await queryMany('DELETE FROM api_tokens WHERE id = $1', [id])
  }
}

// --- Comptes et accès

async function createAccounts(source: Source, choices: Choices) {
  const plan =
    (choices.planId
      ? await queryOne('SELECT id FROM plans WHERE id = $1', [choices.planId])
      : await queryOne('SELECT id FROM plans ORDER BY price, name LIMIT 1')) ?? badRequest('Offre inconnue')
  for (const account of source.accounts) {
    if (state.accounts[account.id]) continue
    const known = await queryOne('SELECT id FROM users WHERE email = $1', [account.email])
    if (known) {
      state.accounts[account.id] = known.id
      continue
    }
    const created = (await queryOne('INSERT INTO users(email, password_hash, plan_id, role) VALUES ($1,$2,$3,$4) RETURNING id', [
      account.email,
      // Le mot de passe de Dokploy continue de marcher.
      account.hash ?? (await hashPassword(randomToken())),
      plan!.id,
      choices.admins?.includes(account.id) ? 'admin' : 'user',
    ]))!
    state.accounts[account.id] = created.id
    if (!account.hash) state.invitations.push({ email: account.email, link: await createPasswordLink(created.id, 24 * 7) })
    say(`Compte ${account.email} créé`)
  }
  await save()
}

/** Ce qui tournait dans Dokploy doit tenir ici : les limites sont relevées au besoin, jamais abaissées. */
async function raiseLimits(userId: string, projects: ProjectPlan[]) {
  const services = projects.flatMap(servicesOf).filter((service) => !service.blocked)
  if (!services.length) return
  const user = await getUser(userId)
  const limits = mergeLimits(user)
  const sum = (value: (service: ServicePlan) => number) => services.reduce((total, service) => total + value(service), 0)
  const memory = (service: ServicePlan) =>
    service.body.memoryMb ??
    // Un fichier suivi dans un dépôt n'est pas encore lu : de quoi loger une application, sa base et son cache.
    (service.project ? 4096 : undefined) ??
    [...String(service.body.compose ?? '').matchAll(/mem_limit: "?(\d+)m/g)].reduce(
      (total, match) => total + Number(match[1]),
      512,
    )
  const disk = (service: ServicePlan) =>
    (service.body.volumes ?? []).reduce((total: number, volume: any) => total + volume.sizeMb, 0) +
    (service.body.volumeSizeMb ?? 0) * Math.max(1, service.data.length)
  const own = (await queryOne(
    'SELECT count(*)::int AS services, coalesce(sum(memory_mb), 0)::int AS memory FROM services WHERE user_id = $1',
    [userId],
  ))!
  await widen(userId, {
    services: own.services + services.length + 5,
    domains: limits.domains + sum((service) => service.domains.length),
    memoryMb: own.memory + Math.ceil(sum(memory) * 1.25),
    cpu: Math.max(...services.map((service) => service.body.cpu ?? 1)),
    // Les données, autant pour leurs sauvegardes, et une image par application.
    diskMb: sum(disk) * 2 + services.length * 4096,
    ...BUILD,
  })
}

/** Dokploy ne limitait pas les constructions : ce qui s'y construisait doit pouvoir l'être ici. */
const BUILD = { imageMb: 8192, sourceMb: 1024, buildMemoryMb: 4096, buildTimeoutSec: 1800, queuedDeployments: 10 }

/** Élargit un compte ; « restoreLimits » le remet ensuite à son offre. */
async function widen(userId: string, wanted: Partial<Record<keyof Limits, number>>) {
  const user = await getUser(userId)
  state.limits[userId] ??= user.limit_overrides
  await save()
  const overrides = raiseOverrides(user.limits, state.limits[userId], user.limit_overrides, wanted)
  await queryMany('UPDATE users SET limit_overrides = $2 WHERE id = $1', [userId, JSON.stringify(overrides)])
}

/** Tout tourne : chaque compte retrouve les limites de son offre, sauf si ses services n'y tiennent pas. */
async function restoreLimits() {
  for (const [userId, before] of Object.entries(state.limits)) {
    const user = await getUser(userId).catch(() => undefined)
    const over = user && (await overflows({ ...user, limit_overrides: before }, user.limits))
    if (over?.length) {
      say(`${user!.email} dépasse son offre « ${user!.plan_name} » (${over.join(', ')}) : lui donner une offre plus grande`)
      continue
    }
    if (user) {
      await queryMany('UPDATE users SET limit_overrides = $2 WHERE id = $1', [userId, JSON.stringify(before)])
      await applyLimitsToServers(userId)
    }
    delete state.limits[userId]
  }
  await save()
}

/** Dokploy enregistre l'adresse de l'application : son nom, unique sur GitHub, en est la fin. */
const appName = (row: Row): string =>
  String(row.githubAppName ?? '')
    .split('/')
    .filter(Boolean)
    .at(-1) ?? String(row.githubAppId)

/** L'application GitHub de Dokploy, avec ses clés : dépôts privés et déploiement automatique, sans rien reconnecter. */
async function githubConnection(source: Source, userId: string, githubId: string, fallbackLogin: string) {
  const row = source.tables.github!.find((entry) => entry.githubId === githubId)
  if (!row?.githubInstallationId || !row.githubPrivateKey) return undefined
  const own: OwnApp = {
    // GitHub accepte aussi le numéro de l'application comme émetteur.
    clientId: String(row.githubClientId ?? row.githubAppId),
    clientSecret: row.githubClientSecret ?? '',
    privateKey: row.githubPrivateKey,
    webhookSecret: row.githubWebhookSecret ?? null,
  }
  const login = await installationLogin(own, row.githubInstallationId).catch(() => fallbackLogin)
  const connection = await queryOne(
    `INSERT INTO git_connections(user_id, provider, base_url, login, installation_id, app_enc, app_name) VALUES ($1,'github',$2,$3,$4,$5,$6)
     ON CONFLICT (user_id, provider, base_url, login, app_name) DO UPDATE SET installation_id = EXCLUDED.installation_id, app_enc = EXCLUDED.app_enc RETURNING id`,
    [userId, config.github.url, login, row.githubInstallationId, encrypt(JSON.stringify(own)), appName(row)],
  )
  return connection!.id as string
}

async function addAccountSettings(source: Source, project: ProjectPlan, userId: string) {
  const user = (await queryOne('SELECT backup_target_enc, alert_webhook_enc FROM users WHERE id = $1', [userId]))!
  const wanted = servicesOf(project).find((service) => service.backup?.destinationId)?.backup!.destinationId
  const target = source.tables.destination!.find((entry) => entry.destinationId === wanted)
  if (target && !user.backup_target_enc) {
    const endpoint = /^https?:/.test(target.endpoint) ? target.endpoint : `https://${target.endpoint}`
    const value = {
      endpoint: endpoint.replace(/\/+$/, ''),
      bucket: target.bucket,
      region: target.region || 'auto',
      accessKey: target.accessKey,
      secretKey: target.secretAccessKey,
    }
    await queryMany('UPDATE users SET backup_target_enc = $2 WHERE id = $1', [userId, encrypt(JSON.stringify(value))])
  }
  if (user.alert_webhook_enc) return
  const inside = source.tables.notification!.filter((entry) => entry.organizationId === project.organizationId)
  const hooks = [...source.tables.discord!, ...source.tables.slack!]
  const hook = hooks.find((entry) =>
    inside.some((n) => (entry.discordId && n.discordId === entry.discordId) || (entry.slackId && n.slackId === entry.slackId)),
  )
  if (hook?.webhookUrl)
    await queryMany('UPDATE users SET alert_webhook_enc = $2 WHERE id = $1', [userId, encrypt(hook.webhookUrl)])
}

// --- Préparer

export function prepare(app: FastifyInstance, wanted: Choices) {
  if (state.phase === 'basculé' || state.phase === 'supprimé') badRequest('La bascule est déjà faite')
  launch(PREPARE, async () => {
    const choices = (state.choices = {
      planId: wanted.planId ?? state.choices.planId,
      owners: { ...state.choices.owners, ...wanted.owners },
      admins: wanted.admins?.length ? wanted.admins : state.choices.admins,
    })
    const source = await readSource()
    await createAccounts(source, choices)
    for (const project of source.projects) {
      const chosen = choices.owners?.[project.id] ?? project.owner
      if (!source.accounts.some((account) => account.id === chosen))
        throw new Error(`« ${project.title} » n’a pas de propriétaire`)
      project.members = [...new Set([project.owner, ...project.members])].filter((id) => id !== chosen)
      project.owner = chosen
      for (const service of servicesOf(project)) await track(project, service)
    }
    await save()
    for (const plan of source.projects.flatMap(servicesOf)) {
      checkStop()
      if (!plan.blocked) await sizeVolumes(plan)
    }
    const owners = new Set(source.projects.map((project) => project.owner))
    for (const owner of owners) await raiseFor(source, owner)
    for (const project of source.projects) await prepareProject(app, source, project)
    // Suspendu dans Dokploy, donc ici aussi. Le propriétaire d'un projet garde son compte : ses sites s'arrêteraient.
    for (const account of source.accounts.filter((entry) => entry.banned && !owners.has(entry.id)))
      await queryMany(
        "UPDATE users SET status = 'suspended', suspend_reason = 'Suspendu dans Dokploy' WHERE id = $1 AND role <> 'admin'",
        [state.accounts[account.id]],
      )
    state.phase = 'préparé'
    const failed = Object.values(state.items).filter((item) => item.status !== 'repris').length
    say(failed ? `Terminé, ${failed} service(s) à revoir` : 'Tout est repris et vérifié. Dokploy tourne toujours.')
  })
}

const raiseFor = (source: Source, owner: string) =>
  raiseLimits(
    state.accounts[owner]!,
    source.projects.filter((project) => project.owner === owner),
  )

async function track(project: ProjectPlan, service: ServicePlan) {
  const old = state.items[service.id]
  // Un service supprimé ici depuis est à reprendre.
  const alive = old?.serviceId && (await queryOne('SELECT 1 FROM services WHERE id = $1', [old.serviceId]))
  service.running = shouldRun(service, old?.running)
  // Ce qui a été noté à la création reste vrai.
  if (alive) service.notes.push(...old.notes)
  state.items[service.id] = {
    id: service.id,
    host: service.host,
    name: service.name,
    kind: service.database?.engine ?? service.kind,
    project: project.title,
    running: service.running,
    notes: [...new Set(service.notes)],
    copied: [],
    status: service.blocked ? 'non repris' : alive && old.status === 'repris' ? 'repris' : 'attente',
    error: service.blocked,
    serviceId: alive ? old!.serviceId : undefined,
  }
}

async function prepareProject(app: FastifyInstance, source: Source, project: ProjectPlan) {
  const userId = state.accounts[project.owner]!
  const id = await ensureProject(userId, project)
  for (const member of project.members)
    if (state.accounts[member] && state.accounts[member] !== userId)
      await queryMany(
        "INSERT INTO project_members(project_id, user_id, role) VALUES ($1,$2,'developer') ON CONFLICT DO NOTHING",
        [id, state.accounts[member]],
      )
  await addAccountSettings(source, project, userId)
  await withWriter(app, userId, async (nkserv) => {
    const { environments } = ((await nkserv.send('GET', '/projects')) as any[]).find((entry) => entry.id === id)
    for (const environment of project.environments) {
      const environmentId: string = environment.isDefault
        ? id
        : (environments.find((entry: any) => entry.name === environment.name)?.id ??
          (await nkserv.send('POST', `/projects/${id}/environments`, { name: environment.name })).id)
      const targets: Target[] = environment.services.map(({ host, name }) => ({ host, name }))
      // Les bases d'abord : leurs nouveaux identifiants entrent dans les variables des applications.
      const ordered = environment.services.toSorted((a, b) => Number(!isBase(a)) - Number(!isBase(b)))
      const started: string[] = []
      for (const plan of ordered) {
        if (job?.stopping) break
        const item = state.items[plan.id]!
        if (item.status === 'non repris') continue
        const done = item.status === 'repris'
        if (!done) Object.assign(item, { status: 'en cours', error: undefined })
        say(`${project.title} : ${plan.name}`)
        try {
          await prepareService(nkserv, source, { plan, item, projectId: id, environmentId, userId, targets, done })
          if (plan.database) started.push(item.serviceId!)
          item.status = 'repris'
        } catch (error) {
          if (job?.stopping) {
            item.status = 'attente'
            break
          }
          Object.assign(item, { status: 'échec', error: (error as Error).message })
          say(`${plan.name} : ${item.error}`)
        }
        item.notes = [...new Set(plan.notes)]
        await save()
      }
      await retryTogether(nkserv, environment.services, started, (plan) =>
        prepareService(nkserv, source, {
          plan,
          item: state.items[plan.id]!,
          projectId: id,
          environmentId,
          userId,
          targets,
          done: false,
        }),
      )
      // Rien ne tourne en double avec Dokploy : ni tâche, ni envoi, ni mémoire occupée pour rien.
      for (const serviceId of started) await nkserv.send('POST', `/services/${serviceId}/stop`, {}).catch(() => {})
      checkStop()
    }
  })
}

/**
 * Essayé seul, un service peut échouer parce qu'il en appelle un autre du même projet, arrêté après son propre essai.
 * Ceux qui marchent sont remis en route le temps de réessayer les autres. `started` : à arrêter ensuite.
 */
async function retryTogether(
  nkserv: Writer,
  plans: ServicePlan[],
  started: string[],
  attempt: (plan: ServicePlan) => Promise<void>,
) {
  const failed = () => plans.filter((plan) => state.items[plan.id]!.status === 'échec' && state.items[plan.id]!.serviceId)
  const start = async (plan: ServicePlan) => {
    const { serviceId } = state.items[plan.id]!
    if (!serviceId || started.includes(serviceId) || !plan.running || isBase(plan)) return
    started.push(serviceId)
    await startAndWait(nkserv, serviceId, plan.name).catch((error) => say(`${plan.name} : ${error.message}`))
  }
  if (!failed().length || !plans.some((plan) => state.items[plan.id]!.status === 'repris')) return
  for (let before = Infinity; failed().length && failed().length < before;) {
    before = failed().length
    for (const plan of plans) if (state.items[plan.id]!.status === 'repris') await start(plan)
    for (const plan of failed()) {
      if (job?.stopping) return
      const item = state.items[plan.id]!
      say(`${plan.name} : nouvel essai avec les autres services du projet`)
      try {
        await attempt(plan)
        Object.assign(item, { status: 'repris', error: undefined })
        await start(plan)
      } catch (error) {
        item.error = (error as Error).message
        say(`${plan.name} : ${item.error}`)
      }
      item.notes = [...new Set(plan.notes)]
      await save()
    }
  }
}

const isBase = (plan: ServicePlan) => !!plan.database || !!plan.cold

async function ensureProject(userId: string, project: ProjectPlan): Promise<string> {
  const known = state.projects[project.id]
  if (known && (await queryOne('SELECT 1 FROM projects WHERE id = $1', [known]))) return known
  const serverId = await server()
  // Un projet du même nom appartient peut-être déjà à ce compte : le sien n'est jamais mélangé avec celui de Dokploy.
  for (let n = 1; n < 50; n++) {
    const name = n === 1 ? project.name : `${project.name.slice(0, 29)}-${n}`
    const created = await transaction((db) => insertProject(db, userId, serverId, name))
    if (!created) continue
    state.projects[project.id] = created.id
    await save()
    return created.id
  }
  throw new Error(`aucun nom libre pour le projet « ${project.title} »`)
}

const ENGINES = ['postgres', 'mysql', 'mariadb', 'mongodb', 'redis']
type Context = {
  plan: ServicePlan
  item: Item
  projectId: string
  environmentId: string
  userId: string
  targets: Target[]
  done: boolean
}

async function prepareService(nkserv: Writer, source: Source, context: Context) {
  const { plan, item, environmentId, targets, done } = context
  const isDatabase = (host: string) =>
    Object.values(state.items).some((entry) => entry.host === host && ENGINES.includes(entry.kind))
  const targetReady = (host: string) => targets.some((entry) => entry.host === host && entry.connection)
  if (!item.serviceId && !plan.database) {
    // Les accès d'une base ne sont connus qu'une fois celle-ci reprise.
    const text = JSON.stringify([plan.body.env ?? {}, plan.body.compose ?? '', plan.files])
    const missing = targets.find(({ host }) => text.includes(host) && isDatabase(host) && !targetReady(host))
    if (missing) throw new Error(`utilise « ${missing.name} », pas encore repris`)
  }
  if (!item.serviceId) {
    // Créé juste avant une coupure, sans avoir été noté.
    const same = await queryOne('SELECT id FROM services WHERE environment_id = $1 AND name = $2', [environmentId, plan.name])
    if (same && !plan.database)
      // Ses variables d'aujourd'hui : elles ont pu être corrigées dans Dokploy depuis.
      await queryMany('UPDATE services SET env_enc = $2 WHERE id = $1', [
        same.id,
        encrypt(JSON.stringify(rewriteEnv(plan.body.env ?? {}, targets).env)),
      ])
    const created: string = same?.id ?? (await createService(nkserv, context))
    await configure(nkserv, source, context, created)
    item.serviceId = created
    await save()
  } else if (!done && !plan.database) await configure(nkserv, source, context, item.serviceId)
  else if (!(await queryOne('SELECT 1 FROM domains WHERE service_id = $1 AND NOT platform', [item.serviceId])))
    await addDomains(nkserv, source, plan, item.serviceId)
  const id = item.serviceId!
  if (plan.database) {
    await startAndWait(nkserv, id, plan.name)
    const target = targets.find((entry) => entry.host === plan.host)!
    target.connection = (await nkserv.send('GET', `/services/${id}`)).connection
    target.database = plan.database
  }
  if (done) return
  await copyData(plan, item, false)
  if (plan.database || plan.cold) return
  if (!plan.running) return void plan.notes.push('arrêté dans Dokploy : repris à l’arrêt')
  await verifyApplication(nkserv, plan, item)
}

async function createService(nkserv: Writer, context: Context): Promise<string> {
  const { plan, projectId, environmentId, targets } = context
  const body = { ...plan.body }
  if (body.env) {
    const { env, changed } = rewriteEnv(body.env, targets)
    body.env = env
    if (changed.length) plan.notes.push(`variables adaptées aux nouvelles adresses : ${changed.join(', ')}`)
  }
  if (body.compose) body.compose = rewrite(body.compose, targets)
  const reachable = plan.domains.length > 0
  const { id } = await nkserv.send('POST', `/projects/${projectId}/services`, {
    ...body,
    kind: plan.kind,
    name: plan.name,
    environmentId,
    autoDeploy: plan.autoDeploy,
    deploy: false,
    // Une adresse de plus, pour essayer avant de changer quoi que ce soit au domaine.
    address: reachable && plan.domains.every((domain) => !domain.generate),
  })
  return id
}

/** Tout ce qui entoure le service. Refait en entier après un échec : une étape manquée laisserait un site sans domaine. */
async function configure(nkserv: Writer, source: Source, { plan, userId, targets }: Context, id: string) {
  if (plan.registry)
    await queryMany(
      'INSERT INTO registries(user_id, server, username, password_enc) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',
      [userId, plan.registry.server, plan.registry.username, encrypt(plan.registry.password)],
    )
  await connectGit(source, plan, id, userId)
  if (plan.unitMemoryMb)
    await queryMany("UPDATE services SET config = config || jsonb_build_object('unitMemoryMb', $2::jsonb) WHERE id = $1", [
      id,
      JSON.stringify(plan.unitMemoryMb),
    ])
  if (plan.project) await nkserv.send('POST', `/services/${id}/compose/read`, {})
  // Tel quel : le mot de passe d'un visiteur peut être plus court que ce que l'écran accepte aujourd'hui.
  if (plan.protection)
    await queryMany('UPDATE services SET auth_enc = $2, auth_user = $3 WHERE id = $1', [
      id,
      encrypt(plan.protection.password),
      plan.protection.user,
    ])
  const planned = await queryOne('SELECT 1 FROM cron_tasks WHERE service_id = $1 LIMIT 1', [id])
  await addExtras(nkserv, { ...plan, protection: undefined, tasks: planned ? [] : plan.tasks }, id, targets)
  if (plan.backup)
    await nkserv
      .send('PUT', `/services/${id}/backup-schedule`, { everyHours: plan.backup.everyHours, keep: plan.backup.keep })
      .catch((error) => plan.notes.push(`sauvegarde programmée non reprise : ${error.message}`))
  await addDomains(nkserv, source, plan, id)
}

async function connectGit(source: Source, plan: ServicePlan, id: string, userId: string) {
  const url: string | undefined = plan.body.url
  if (!url) return
  const { host, pathname } = new URL(url)
  const login = pathname.split('/')[1]!
  let connection: string | undefined
  if (plan.githubId) connection = await githubConnection(source, userId, plan.githubId, login)
  else if (host === new URL(config.github.url).host) {
    // Un dépôt GitHub donné par son adresse ou par une clé SSH : l'application déjà installée sur ce compte y donne accès.
    const own = source.tables.application!.find((entry) => entry.githubId && entry.owner?.toLowerCase() === login.toLowerCase())
    if (own) connection = await githubConnection(source, userId, own.githubId, login)
  } else {
    const provider = source.tables.gitlab!.find((entry) => entry.accessToken && new URL(entry.gitlabUrl).host === host)
    if (provider) await queryMany('UPDATE services SET git_token_enc = $2 WHERE id = $1', [id, encrypt(provider.accessToken)])
    plan.notes.push(`dépôt sur ${host} : s’il est privé, reconnecter ce compte Git pour les prochains déploiements`)
  }
  if (connection) await queryMany('UPDATE services SET git_connection_id = $2 WHERE id = $1', [id, connection])
}

/** Dokploy servait déjà ces domaines sur cette machine, et c'est l'administrateur qui les reprend : la preuve est faite. */
async function addDomains(nkserv: Writer, source: Source, plan: ServicePlan, id: string) {
  const present = await queryMany('SELECT hostname, path, platform FROM domains WHERE service_id = $1', [id])
  for (const domain of plan.domains) {
    const same = (row: Row) => (domain.generate ? row.platform : row.hostname === domain.hostname && row.path === domain.path)
    if (present.some(same)) continue
    try {
      const { id: domainId } = await nkserv.send('POST', `/services/${id}/domains`, domain)
      if (!domain.hostname) continue
      const row = (await queryOne('SELECT * FROM domains WHERE id = $1', [domainId]))!
      const held = await queryOne('SELECT 1 FROM domains WHERE hostname = $1 AND user_id <> $2 AND verified', [
        row.hostname,
        row.user_id,
      ])
      if (held) plan.notes.push(`domaine ${row.hostname} déjà tenu par un autre compte : à vérifier par DNS`)
      else await queryMany('UPDATE domains SET verified = true WHERE id = $1', [domainId])
      await addCertificate(source, row)
    } catch (error) {
      plan.notes.push(`domaine ${domain.hostname ?? 'généré'} non repris : ${(error as Error).message}`)
    }
  }
}

async function addCertificate(source: Source, domain: Row) {
  for (const entry of source.tables.certificate!)
    try {
      const { chain, key, expires } = parseCertificate(entry.certificateData, entry.privateKey, domain.hostname)
      await queryMany('UPDATE domains SET cert_pem = $2, key_enc = $3, cert_expires_at = $4 WHERE id = $1', [
        domain.id,
        chain,
        encrypt(key),
        expires,
      ])
      return
    } catch {
      // Celui d'un autre domaine, ou expiré.
    }
}

async function sizeVolumes(plan: ServicePlan) {
  const { data, sizes } = await agent('dokployMeasure', {
    sources: plan.data.map((entry) => entry.source),
    project: plan.project,
  })
  if (plan.project) {
    plan.data = data
    plan.body.volumeSizeMb = 1024
  }
  plan.data.forEach(({ volume, source }, index) => {
    const { usedMb, error } = sizes[index]
    if (error) plan.notes.push(`${source.from} : ${error}`)
    const sizeMb = Math.max(1024, Math.ceil(usedMb * 1.5))
    const own = plan.body.volumes?.find((entry: any) => entry.name === volume)
    if (own) own.sizeMb = sizeMb
    else plan.body.volumeSizeMb = Math.max(plan.body.volumeSizeMb ?? 1024, sizeMb)
  })
}

/** `final` : Dokploy est arrêté, la copie est définitive et contrôlée. */
async function copyData(plan: ServicePlan, item: Item, final: boolean) {
  const service = (await queryOne('SELECT id, user_id FROM services WHERE id = $1', [item.serviceId]))!
  const volumes = await queryMany('SELECT id, name, size_mb FROM volumes WHERE service_id = $1', [service.id])
  const target = (volume: Row) => ({
    serviceId: service.id,
    userId: service.user_id,
    volumeId: volume.id,
    sizeMb: volume.size_mb,
    verify: final,
  })
  if (plan.database) {
    // Une base neuve peut refuser l'import juste après le démarrage de son conteneur.
    for (let attempt = 1; ; attempt++)
      try {
        const { notes } = await agent('dokployCopyDatabase', { ...target(volumes[0]!), host: plan.host, database: plan.database })
        plan.notes.push(...notes)
        break
      } catch (error) {
        if (attempt === 10 || !/connect|starting up|shutting down|socket|refused|Aucun conteneur/i.test((error as Error).message))
          throw error
        await sleep(3000)
      }
    if (final) item.copied = plan.data.map((entry) => entry.source.from)
    return
  }
  if (plan.cold && !final) return
  if (plan.project && !plan.data.length) plan.data = (await agent('dokployMeasure', { sources: [], project: plan.project })).data
  for (const { volume, source } of plan.data) {
    const found = volumes.find((entry) => entry.name === volume)
    if (!found) {
      if (final) plan.notes.push(`volume ${source.from} sans équivalent ici : gardé dans Docker`)
      continue
    }
    await agent('dokployCopyVolume', { ...target(found), source })
    if (final && source.type === 'volume') item.copied.push(source.from)
  }
}

async function waitDeployment(nkserv: Writer, id: string): Promise<{ status: string; error?: string }> {
  // Une construction a son propre délai, fixé par l'offre : celui-ci n'est qu'un garde-fou.
  for (let attempt = 0; attempt < 2700; attempt++) {
    const [last] = (await nkserv.send('GET', `/services/${id}`)).deployments
    if (['live', 'failed', 'canceled'].includes(last?.status)) {
      checkStop()
      return last
    }
    // L'annulation n'a pas abouti : ne pas attendre la fin d'une longue construction.
    if (job?.stopping && Date.now() - job.stopping > 90_000) checkStop()
    await sleep(2000)
  }
  return { status: 'failed', error: 'aucune réponse après 90 minutes' }
}

/** Démarre un service, ou le déploie s'il ne l'a jamais été, et attend qu'il soit en marche. */
async function startAndWait(nkserv: Writer, id: string, name: string) {
  const { current_deployment } = (await queryOne('SELECT current_deployment FROM services WHERE id = $1', [id]))!
  if (!current_deployment) {
    await nkserv.send('POST', `/services/${id}/deploy`, {})
    const { status, error } = await waitDeployment(nkserv, id)
    if (status !== 'live') throw new Error(`démarrage impossible : ${error ?? status}`)
    return
  }
  await nkserv.send('POST', `/services/${id}/start`, {})
  // Ses conteneurs ont pu être effacés par le nettoyage de Dokploy : il est alors reconstruit, ce qui prend son temps.
  const end = Date.now() + 30 * 60_000
  for (let left = 90; left > 0 && Date.now() < end;) {
    await sleep(1000)
    const { state: now } = await nkserv.send('GET', `/services/${id}`)
    if (now === 'en marche') return
    if (now !== 'déploiement') left--
  }
  throw new Error(`« ${name} » ne démarre pas`)
}

/** Construit, démarre, vérifie que l'application répond, puis l'arrête : la bascule n'aura plus rien à construire. */
async function verifyApplication(nkserv: Writer, plan: ServicePlan, item: Item) {
  const id = item.serviceId!
  let last: { status: string; error?: string } = { status: 'failed', error: 'aucun dépôt' }
  if (plan.kind !== 'git' || plan.body.url) {
    await nkserv.send('POST', `/services/${id}/deploy`, {})
    last = await waitDeployment(nkserv, id)
  }
  if (last.status !== 'live' && plan.kind === 'git') {
    // Construite autrement par Dokploy : son image, qui marche déjà, prend le relais.
    const { image } = await agent('dokployKeepImage', { host: plan.host, serviceId: id }).catch(() => {
      throw new Error(last.error ?? 'construction impossible')
    })
    await queryMany(
      "UPDATE services SET kind = 'image', config = (config - 'mode' - 'dockerfile') || jsonb_build_object('image', $2::text) WHERE id = $1",
      [id, image],
    )
    plan.notes.push(
      `image construite par Dokploy gardée (${last.error ?? 'pas de dépôt'}) : choisir le dépôt pour les prochaines versions`,
    )
    await nkserv.send('POST', `/services/${id}/deploy`, {})
    last = await waitDeployment(nkserv, id)
  }
  if (last.status !== 'live') throw new Error(last.error ?? 'l’application ne démarre pas')
  await nkserv.send('POST', `/services/${id}/stop`, {})
}

// --- Basculer

const hosts = () =>
  Object.values(state.items)
    .filter((item) => item.status === 'repris')
    .map((item) => item.host)

export function switchOver(app: FastifyInstance, options: { force?: boolean }) {
  if (state.phase !== 'préparé') badRequest('Lancez d’abord la reprise')
  const behind = Object.values(state.items).filter((item) => item.status !== 'repris' && item.running)
  if (behind.length && !options.force)
    throw new HttpError(
      409,
      `Pas encore repris : ${behind.map((item) => item.name).join(', ')}. Ils s’arrêteraient avec Dokploy.`,
    )
  launch('Bascule', async () => {
    const source = await readSource()
    const unknown = source.projects.flatMap(servicesOf).filter((service) => !state.items[service.id])
    if (unknown.length)
      throw new Error(
        `Créés dans Dokploy depuis la reprise : ${unknown.map((service) => service.name).join(', ')}. Relancer la reprise d’abord.`,
      )
    const plans = source.projects.flatMap((project) =>
      servicesOf(project)
        .filter((plan) => state.items[plan.id]!.status === 'repris')
        .map((plan) => ({ plan, item: state.items[plan.id]! })),
    )
    for (const { plan, item } of plans) plan.running = shouldRun(plan, item.running)
    const settings = source.tables.webServerSettings![0]
    // Remises à l'offre depuis la reprise, elles empêcheraient les services de démarrer.
    for (const project of source.projects) project.owner = state.choices.owners?.[project.id] ?? project.owner
    for (const owner of new Set(source.projects.map((project) => project.owner))) await raiseFor(source, owner)
    try {
      await finalCopy(app, plans)
    } catch (error) {
      say('La copie finale a échoué : Dokploy est remis en marche')
      await stopHere(
        app,
        plans.map(({ item }) => item),
      )
      await agent('dokployStart')
      throw error
    }
    say('Ports 80 et 443')
    const { count } = await agent('dokployCertificates').catch(() => ({ count: 0 }))
    if (count) say(`${count} certificat(s) HTTPS repris`)
    await agent('dokployStop', { hosts: [], proxy: true })
    // À partir d'ici, un retour passe par le bouton « Revenir à Dokploy ».
    state.phase = 'basculé'
    state.switchedAt = new Date().toISOString()
    await save()
    const admin = await queryOne("SELECT email FROM users WHERE role = 'admin' ORDER BY created_at LIMIT 1")
    try {
      await setProxy({ port: 80, email: settings?.letsEncryptEmail || admin!.email })
    } catch (error) {
      say('Le port 80 n’a pas pu être pris : Dokploy est remis en marche')
      await restore(
        app,
        plans.map(({ item }) => item),
      )
      throw error
    }
    for (const { plan, item } of plans.toSorted((a, b) => Number(isBase(b.plan)) - Number(isBase(a.plan)))) {
      if (!plan.running) {
        say(`${plan.name} était arrêté dans Dokploy : laissé à l’arrêt`)
        continue
      }
      say(`Démarrage de ${plan.name}`)
      await asOwner(app, item, (nkserv) => startAndWait(nkserv, item.serviceId!, plan.name)).catch((error) => {
        item.error = `ne démarre pas : ${error.message}`
      })
    }
    // Démarré avant celui dont il dépend, un service a pu tomber : tout tourne maintenant.
    for (const { plan, item } of plans.filter((entry) => entry.item.error && entry.plan.running)) {
      say(`Nouvel essai de ${plan.name}`)
      await stopHere(app, [item])
      await asOwner(app, item, (nkserv) => startAndWait(nkserv, item.serviceId!, plan.name)).then(
        () => (item.error = undefined),
        () => {},
      )
    }
    await moveWebhooks()
    await restoreLimits().catch((error) => say(`Limites non remises à l’offre : ${error.message}`))
    const down = plans.filter(({ item }) => item.error)
    say(down.length ? `Basculé, mais ${down.length} service(s) ne démarrent pas` : 'Basculé : nkserv sert tous les sites')
  })
}

/** Redéploie ce qui est en panne, au nom de son propriétaire : rien à ouvrir, aucun compte à changer. */
export function repair(app: FastifyInstance) {
  if (state.phase !== 'basculé') badRequest('Basculez d’abord vers nkserv')
  const broken = Object.values(state.items).filter((item) => item.status === 'repris' && item.serviceId && item.error)
  if (!broken.length) badRequest('Aucun service en panne')
  launch(REPAIR, async () => {
    for (const item of broken) {
      say(`Réparation de ${item.name}`)
      await asOwner(app, item, async (nkserv) => {
        const { user_id: owner } = (await queryOne('SELECT user_id FROM services WHERE id = $1', [item.serviceId]))!
        await widen(owner, BUILD)
        await nkserv.send('POST', `/services/${item.serviceId}/deploy`, {})
        const { status, error } = await waitDeployment(nkserv, item.serviceId!)
        if (status !== 'live') throw new Error(error ?? status)
        await startAndWait(nkserv, item.serviceId!, item.name)
      }).then(
        () => {
          item.error = undefined
          say(`${item.name} est en marche`)
        },
        (error) => {
          item.error = `ne démarre pas : ${error.message}`
          say(`${item.name} : ${error.message}`)
        },
      )
      await save()
    }
    await restoreLimits().catch((error) => say(`Limites non remises à l’offre : ${error.message}`))
    const down = broken.filter((item) => item.error).length
    say(down ? `${down} service(s) ne démarrent toujours pas` : 'Tout est réparé')
  })
}

async function asOwner<T>(app: FastifyInstance, item: Item, work: (nkserv: Writer) => Promise<T>) {
  const service = await queryOne('SELECT user_id FROM services WHERE id = $1', [item.serviceId])
  if (!service) throw new Error('supprimé dans nkserv')
  return withWriter(app, service.user_id, work)
}

/** Plus rien n'écrit dans Dokploy : cette copie est complète, et comptée. */
async function finalCopy(app: FastifyInstance, plans: { plan: ServicePlan; item: Item }[]) {
  const bases = plans.filter(({ plan }) => plan.database)
  for (const { plan, item } of bases) {
    say(`Démarrage de la base ${plan.name}`)
    await asOwner(app, item, (nkserv) => startAndWait(nkserv, item.serviceId!, plan.name))
  }
  say('Arrêt des applications dans Dokploy')
  // Dokploy en premier : il ne relancera ni ne déploiera rien pendant la copie.
  await agent('dokployStop', {
    hosts: ['dokploy', ...plans.filter(({ plan }) => !plan.database).map(({ plan }) => plan.host)],
    proxy: false,
  })
  for (const { plan, item } of plans) {
    if (!plan.data.length && !plan.project && !plan.database) continue
    say(`Copie finale de ${plan.name}`)
    item.copied = []
    await copyData(plan, item, true)
    item.error = undefined
    await save()
  }
  await agent('dokployStop', { hosts: bases.map(({ plan }) => plan.host), proxy: false })
  // Arrêtée dans Dokploy, elle n'était en marche que pour recevoir ses données.
  await stopHere(
    app,
    bases.filter(({ plan }) => !plan.running).map(({ item }) => item),
  )
}

async function stopHere(app: FastifyInstance, items: Item[]) {
  for (const item of items)
    await asOwner(app, item, (nkserv) => nkserv.send('POST', `/services/${item.serviceId}/stop`, {})).catch(() => {})
}

/** Chaque application GitHub reprise prévient maintenant nkserv, au lieu de Dokploy. */
async function moveWebhooks(back = false) {
  const url = `${config.publicUrl}/hooks/github`
  if (!back && !reachableFromInternet(config.publicUrl))
    return say('GitHub ne peut pas joindre cette adresse : déploiement automatique en attente')
  const seen = new Set<string>()
  for (const row of await queryMany('SELECT app_enc FROM git_connections WHERE app_enc IS NOT NULL')) {
    const own = readOwnApp(row.app_enc)!
    if (seen.has(own.clientId)) continue
    seen.add(own.clientId)
    const target = back ? state.webhooks[own.clientId] : url
    if (!target) continue
    await moveWebhook(own, target).then(
      (before) => {
        // L'adresse d'origine, même si celle de nkserv change ensuite.
        if (!back && before !== url) state.webhooks[own.clientId] ??= before
      },
      (error) => say(`Webhook GitHub non déplacé : ${error.message}`),
    )
  }
}

/** L'adresse de nkserv a changé : GitHub doit la connaître. */
export async function followAddress() {
  if (state.phase !== 'basculé' && state.phase !== 'supprimé') return
  await moveWebhooks()
  await save()
}

export function goBack(app: FastifyInstance) {
  // Possible aussi quand une bascule a été coupée en route.
  if (state.phase !== 'basculé' && state.phase !== 'préparé') badRequest('Rien à annuler')
  launch('Retour à Dokploy', async () => {
    say('Arrêt des services dans nkserv')
    await restore(
      app,
      Object.values(state.items).filter((item) => item.serviceId),
    )
    await moveWebhooks(true)
    say('Dokploy sert à nouveau les sites')
  })
}

async function restore(app: FastifyInstance, items: Item[]) {
  await stopHere(app, items)
  await setProxy(null)
  say('Redémarrage de Dokploy')
  await agent('dokployStart')
  state.phase = 'préparé'
  await save()
}

// --- Supprimer Dokploy

export async function removeDokploy(app: FastifyInstance, options: { erase: boolean; force: boolean }) {
  if (state.phase !== 'basculé') badRequest('Basculez d’abord vers nkserv')
  const items = Object.values(state.items)
  await refreshErrors()
  const lost = items.filter((item) => item.status !== 'repris' || item.error)
  if (lost.length && !options.force)
    throw new HttpError(409, `Pas repris ou en panne : ${lost.map((item) => item.name).join(', ')}`)
  launch('Suppression de Dokploy', async () => {
    say('Archive des réglages de Dokploy')
    state.archive = (await agent('dokployArchive')).path
    say('Retrait de Dokploy')
    const { left } = await agent('dokployRemove', {
      hosts: hosts(),
      // Seulement ce dont la copie finale a été comptée : le reste demeure dans Docker.
      volumes: options.erase
        ? items.filter((item) => item.status === 'repris' && !item.error).flatMap((item) => item.copied)
        : [],
      erase: options.erase,
    })
    state.left = left
    state.phase = 'supprimé'
    await configureProxy()
    say('Dokploy est supprimé')
  })
}

export type { AccountPlan }
