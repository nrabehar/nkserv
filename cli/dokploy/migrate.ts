// Reprise d'un serveur Dokploy : lecture par son API, création par celle de nkserv. Dokploy n'est jamais modifié.
import { randomUUID } from 'node:crypto'
import http from 'node:http'
import https from 'node:https'
import { setTimeout as sleep } from 'node:timers/promises'
import {
  convertApplication,
  convertCompose,
  convertDatabase,
  type DokployEngine,
  type Plan,
  rewrite,
  rewriteEnv,
  slug,
  type Target,
  unique,
} from './convert.ts'
import { archive, containerOf, dockerReady, dumps, measure, projectVolumes, redisArchive } from './copy.ts'

type Any = Record<string, any>
export type Options = { apply: boolean; data: boolean; overwrite: boolean; project?: string }
export type Access = { url: string; token: string }
type EnvironmentPlan = { name: string; isDefault: boolean; services: Plan[] }
type ProjectPlan = { name: string; environments: EnvironmentPlan[] }

const CHUNK = 4 * 1048576
export const DATABASES: DokployEngine[] = ['postgres', 'mysql', 'mariadb', 'mongo', 'redis']

/** `fetch` abandonne après cinq minutes sans réponse : un gros import dure plus longtemps. */
function call(address: string, method: string, headers: Record<string, string>, body?: Buffer | string): Promise<any> {
  return new Promise((resolve, reject) => {
    const { request } = address.startsWith('https:') ? https : http
    const outgoing = request(address, { method, headers }, (response) => {
      const parts: Buffer[] = []
      response.on('data', (part) => parts.push(part))
      response.on('error', reject)
      response.on('end', () => {
        const text = Buffer.concat(parts).toString()
        let value: any
        try {
          value = JSON.parse(text)
        } catch {
          value = undefined
        }
        if (response.statusCode! < 300 && value !== undefined) return resolve(value)
        const message = value?.error ?? value?.message ?? `réponse ${response.statusCode} de ${new URL(address).host}`
        const retryAfter = response.statusCode === 429 ? Number(response.headers['retry-after']) || 60 : undefined
        reject(Object.assign(new Error(message), { retryAfter, status: response.statusCode }))
      })
    })
    outgoing.on('error', reject)
    outgoing.end(body)
  })
}

/** Une clé Dokploy peut être limitée en débit : une courte limite s'attend, une longue demande une autre clé. */
const reader =
  ({ url, token }: Access) =>
  async (path: string, query: Record<string, string> = {}): Promise<any> => {
    for (let attempt = 1; ; attempt++)
      try {
        return await call(`${url.replace(/\/$/, '')}/api/${path}?${new URLSearchParams(query)}`, 'GET', { 'x-api-key': token })
      } catch (error) {
        const { retryAfter } = error as { retryAfter?: number }
        if (!retryAfter) throw error
        if (retryAfter > 120 || attempt === 10)
          throw new Error('Cette clé d’API Dokploy a atteint sa limite de requêtes : en créer une sans limitation de débit', {
            cause: error,
          })
        console.log(`Dokploy limite les requêtes de cette clé : reprise dans ${retryAfter} s`)
        await sleep(retryAfter * 1000)
      }
  }

const writer = ({ url, token }: Access) => {
  const base = `${url.replace(/\/$/, '')}/api`
  const headers = { authorization: `Bearer ${token}` }
  return {
    send: (method: string, path: string, body?: unknown) =>
      call(
        base + path,
        method,
        body === undefined ? headers : { ...headers, 'content-type': 'application/json' },
        body === undefined ? undefined : JSON.stringify(body),
      ),
    chunk: (path: string, body: Buffer) =>
      call(base + path, 'PUT', { ...headers, 'content-type': 'application/octet-stream' }, body),
  }
}
export type Writer = Pick<ReturnType<typeof writer>, 'send'>
type Uploader = ReturnType<typeof writer>

/** Une clé sans ce droit, ou un Dokploy plus ancien, n'empêche pas de reprendre le reste. */
async function readTasks(get: ReturnType<typeof reader>, id: string, notes: string[]): Promise<Plan['tasks']> {
  try {
    const schedules: Any[] = await get('schedule.list', { id, scheduleType: 'application' })
    if (schedules.some(({ timezone }) => timezone && timezone !== 'UTC'))
      notes.push('tâches planifiées : heures à vérifier, nkserv compte en temps universel')
    return schedules.map(({ name, cronExpression, command, enabled }) => ({
      name: String(name).slice(0, 60),
      schedule: cronExpression,
      command,
      enabled: enabled !== false,
    }))
  } catch (error) {
    if (!(error as { status?: number }).status) throw error
    notes.push(`tâches planifiées illisibles : ${(error as Error).message}`)
    return []
  }
}

/** Tout ce que la clé d'API permet de voir, converti. */
export async function readDokploy(access: Access, only?: string): Promise<ProjectPlan[]> {
  const get = reader(access)
  const names = new Set<string>()
  const plans: ProjectPlan[] = []
  for (const project of (await get('project.all')) as Any[]) {
    if (only && project.name !== only) continue
    const environments: EnvironmentPlan[] = []
    const taken = new Set<string>()
    for (const environment of (project.environments ?? []) as Any[]) {
      const services: Plan[] = []
      for (const type of DATABASES)
        for (const { [`${type}Id`]: id } of environment[type] ?? [])
          services.push(convertDatabase(type, await get(`${type}.one`, { [`${type}Id`]: id })))
      for (const { applicationId } of environment.applications ?? [])
        services.push(convertApplication(await get('application.one', { applicationId })))
      for (const service of services.filter((entry) => entry.kind === 'git' || entry.kind === 'image'))
        service.tasks = await readTasks(get, service.id, service.notes)
      for (const { composeId } of environment.compose ?? [])
        services.push(convertCompose(await get('compose.one', { composeId })))
      for (const { name } of environment.libsql ?? []) console.log(`! ${project.name}/${name} : libsql n'existe pas dans nkserv`)
      const used = new Set<string>()
      for (const service of services) service.name = unique(service.name, used)
      const isDefault = !!environment.isDefault
      environments.push({ name: isDefault ? 'production' : unique(slug(environment.name), taken), isDefault, services })
    }
    if (environments.some((environment) => environment.services.length))
      plans.push({ name: unique(slug(project.name), names), environments })
  }
  if (only && !plans.length) throw new Error(`Projet « ${only} » introuvable ou vide dans Dokploy`)
  return plans
}

/** La taille des volumes suit celle des données, avec de la marge. */
async function sizeVolumes(plan: Plan) {
  if (plan.project) {
    plan.data = await projectVolumes(plan.project)
    plan.body.volumeSizeMb = 1024
  }
  for (const { volume, source } of plan.data) {
    const used = await measure(source).catch((error) => {
      plan.notes.push(`${source.from} : ${String(error.message).trim().split('\n').at(-1)}`)
      return 0
    })
    const sizeMb = Math.max(1024, Math.ceil(used * 1.5))
    if (plan.kind === 'image' || plan.kind === 'git')
      plan.body.volumes.find((entry: Any) => entry.name === volume).sizeMb = sizeMb
    else plan.body.volumeSizeMb = Math.max(plan.body.volumeSizeMb, sizeMb)
  }
}

async function upload(nkserv: Uploader, target: string, source: AsyncIterable<Buffer>) {
  const id = randomUUID()
  let offset = 0
  let parts: Buffer[] = []
  let size = 0
  const flush = async () => {
    const chunk = Buffer.concat(parts)
    parts = []
    size = 0
    for (let at = 0; at < chunk.length; at += CHUNK) {
      const piece = chunk.subarray(at, at + CHUNK)
      await nkserv.chunk(`${target}/import/${id}?offset=${offset}`, piece)
      offset += piece.length
    }
  }
  for await (const part of source) {
    parts.push(part)
    size += part.length
    if (size >= CHUNK) await flush()
  }
  await flush()
  if (!offset) throw new Error('export vide')
  await nkserv.send('POST', `${target}/import`, { upload: id })
  return offset
}

const megabytes = (bytes: number) => `${Math.max(0.1, bytes / 1048576).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`

async function copyDatabase(nkserv: Uploader, plan: Plan, id: string) {
  if (plan.database!.engine === 'redis') {
    const [volume] = (await nkserv.send('GET', `/services/${id}`)).volumes
    console.log(`    contenu de Redis : ${megabytes(await upload(nkserv, `/volumes/${volume.id}`, await redisArchive(plan)))}`)
    return
  }
  for (const { label, open } of await dumps(plan)) {
    // Une base neuve peut accepter l'import un peu après le démarrage de son conteneur.
    for (let attempt = 1; ; attempt++)
      try {
        console.log(`    données de « ${label} » : ${megabytes(await upload(nkserv, `/services/${id}`, open()))}`)
        break
      } catch (error) {
        if (attempt === 10 || !/connect|starting up|shutting down|socket|refused/i.test((error as Error).message)) throw error
        await sleep(5000)
      }
  }
}

async function waitLive(nkserv: Writer, id: string) {
  for (let i = 0; i < 300; i++) {
    const [last] = (await nkserv.send('GET', `/services/${id}`)).deployments
    if (last?.status === 'live') return
    if (['failed', 'canceled'].includes(last?.status)) throw new Error(`démarrage impossible : ${last.error}`)
    await sleep(2000)
  }
  throw new Error('la base n’a pas démarré en 10 minutes')
}

const say = (plan: Plan) => {
  console.log(`  ${plan.blocked ? '✗' : '•'} ${plan.name} (${plan.kind === 'database' ? plan.database!.engine : plan.kind})`)
  if (plan.blocked) console.log(`      non repris : ${plan.blocked}`)
  for (const note of new Set(plan.notes)) console.log(`      à savoir : ${note}`)
}

/** Renvoie le nombre de services qui n'ont pas pu être repris. */
export async function migrate(from: Access, to: Access | undefined, options: Options): Promise<number> {
  if (options.data)
    await dockerReady().catch(() => Promise.reject(new Error('--donnees : à lancer sur le serveur Dokploy, avec accès à docker')))
  const projects = await readDokploy(from, options.project)
  let failed = 0
  if (options.data)
    for (const plan of projects.flatMap((project) => project.environments.flatMap((entry) => entry.services)))
      if (!plan.blocked) await sizeVolumes(plan)
  if (!options.apply) {
    for (const project of projects)
      for (const environment of project.environments) {
        console.log(`\n${project.name} / ${environment.name}`)
        environment.services.forEach(say)
      }
    console.log('\nAperçu seulement, rien n’a été créé. Ajouter --appliquer pour lancer la reprise.')
    return projects.flatMap((p) => p.environments.flatMap((e) => e.services)).filter((plan) => plan.blocked).length
  }
  const nkserv = writer(to!)
  const existing = (await nkserv.send('GET', '/projects')) as Any[]
  for (const project of projects) {
    const known = existing.find((entry) => entry.name === project.name && entry.role === 'owner')
    const { id: projectId } = known ?? (await nkserv.send('POST', '/projects', { name: project.name }))
    for (const environment of project.environments) {
      console.log(`\n${project.name} / ${environment.name}`)
      const environmentId = environment.isDefault
        ? projectId
        : (known?.environments.find((entry: Any) => entry.name === environment.name)?.id ??
          (await nkserv.send('POST', `/projects/${projectId}/environments`, { name: environment.name })).id)
      const targets: Target[] = environment.services.map(({ host, name }) => ({ host, name }))
      // Les bases d'abord : leurs nouveaux identifiants entrent dans les variables des applications.
      for (const plan of environment.services) {
        const present = known?.services.find((entry: Any) => entry.name === plan.name && entry.environmentId === environmentId)
        try {
          await migrateService(nkserv, plan, { projectId, environmentId, targets, present, options })
        } catch (error) {
          plan.blocked = (error as Error).message
        }
        say(plan)
        if (plan.blocked) failed++
      }
    }
  }
  const kept = projects.flatMap((p) => p.environments.flatMap((e) => e.services)).filter((plan) => plan.kept)
  if (kept.length) {
    console.log(`\nDonnées NON copiées, car ces services existaient déjà : ${kept.map((plan) => plan.name).join(', ')}.`)
    console.log('Après une reprise interrompue, ou pour prendre les dernières données : relancer avec --donnees --ecraser.')
  }
  console.log(failed ? `\n${failed} service(s) à reprendre à la main.` : '\nTous les services ont été repris.')
  console.log('Les applications sont créées à l’arrêt : vérifier leurs variables, les déployer, puis changer le DNS.')
  return failed
}

/** Ce qui entoure le service : un refus se signale sans empêcher la suite. */
export async function addExtras(nkserv: Writer, plan: Plan, id: string, targets: Target[]) {
  const attempt = async (what: string, action: () => Promise<unknown>) => {
    try {
      await action()
    } catch (error) {
      plan.notes.push(`${what} non repris : ${(error as Error).message}`)
    }
  }
  if (plan.files.length) {
    const files = plan.files.map((file) => ({ ...file, content: rewrite(file.content, targets) }))
    await attempt('fichiers de configuration', () => nkserv.send('PUT', `/services/${id}/files`, { files }))
  }
  if (plan.protection)
    await attempt('accès par mot de passe', () =>
      nkserv.send('PUT', `/services/${id}/protection`, { enabled: true, ...plan.protection }),
    )
  if (plan.redirects)
    await attempt('redirections', () => nkserv.send('PUT', `/services/${id}/redirects`, { redirects: plan.redirects }))
  for (const { enabled, ...task } of plan.tasks ?? [])
    if (enabled) await attempt(`tâche « ${task.name} »`, () => nkserv.send('POST', `/services/${id}/tasks`, task))
    else plan.notes.push(`tâche « ${task.name} » désactivée dans Dokploy, non reprise`)
}

async function migrateService(
  nkserv: Uploader,
  plan: Plan,
  context: { projectId: string; environmentId: string; targets: Target[]; present?: Any; options: Options },
) {
  if (plan.blocked) return
  const { projectId, environmentId, targets, present, options } = context
  // Avant de créer quoi que ce soit : une base arrêtée n'a rien à donner.
  if (options.data && plan.kind === 'database' && (!present || options.overwrite)) await containerOf(plan.host)
  let id: string = present?.id
  if (!present) {
    const body = { ...plan.body }
    if (body.env) {
      const { env, changed } = rewriteEnv(body.env, targets)
      body.env = env
      if (changed.length) plan.notes.push(`variables adaptées aux nouvelles adresses : ${changed.join(', ')}`)
    }
    if (body.compose) body.compose = rewrite(body.compose, targets)
    id = (
      await nkserv.send('POST', `/projects/${projectId}/services`, {
        ...body,
        kind: plan.kind,
        name: plan.name,
        environmentId,
        deploy: plan.kind === 'database',
      })
    ).id
    if (plan.project)
      try {
        await nkserv.send('POST', `/services/${id}/compose/read`, {})
        plan.read = true
      } catch (error) {
        plan.notes.push(`dépôt non lu : ${(error as Error).message}. Régler la source, déployer, puis --donnees --ecraser`)
      }
    await addExtras(nkserv, plan, id, targets)
    for (const domain of plan.domains)
      try {
        const { record } = await nkserv.send('POST', `/services/${id}/domains`, domain)
        if (record) plan.notes.push(`domaine ${domain.hostname} : ajouter au DNS un TXT ${record.name} = ${record.value}`)
      } catch (error) {
        plan.notes.push(`domaine ${domain.hostname ?? 'généré'} non repris : ${(error as Error).message}`)
      }
  } else plan.notes.push('existe déjà dans nkserv : réglages laissés tels quels')
  if (plan.kind === 'database') {
    if (!present) await waitLive(nkserv, id)
    const target = targets.find((entry) => entry.host === plan.host)!
    target.connection = (await nkserv.send('GET', `/services/${id}`)).connection
    target.database = plan.database
  }
  if (!options.data) {
    if (plan.data.length && !present) plan.notes.push('données non copiées : relancer avec --donnees --ecraser')
    return
  }
  // Une seconde copie effacerait ce qui a été écrit depuis dans nkserv.
  if (present && !options.overwrite) return void (plan.kept = plan.data.length > 0)
  if (plan.kind === 'database') return copyDatabase(nkserv, plan, id)
  if (plan.project && !present && !plan.read) return
  const { volumes } = await nkserv.send('GET', `/services/${id}`)
  for (const { volume, source } of plan.data)
    try {
      const target = volumes.find((entry: Any) => entry.name === volume)
      if (!target) throw new Error('volume absent du service')
      console.log(`    volume « ${volume} » : ${megabytes(await upload(nkserv, `/volumes/${target.id}`, await archive(source)))}`)
    } catch (error) {
      throw new Error(`service créé, mais volume « ${volume} » non copié : ${(error as Error).message}`, { cause: error })
    }
}
