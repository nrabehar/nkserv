// Reprise d'un Dokploy installé sur la même machine : lecture directe de sa base, copie sur place, arrêt, retour, retrait.
import { execFile, spawn } from 'node:child_process'
import { createDecipheriv, createHmac, randomUUID } from 'node:crypto'
import { createWriteStream, existsSync } from 'node:fs'
import { chmod, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { containerOf, dumps, measure, projectVolumes, redisArchive } from '../../../cli/dokploy/copy.ts'
import type { Plan, Source } from '../../../cli/dokploy/convert.ts'
import { agentConfig } from '../config.ts'
import { dockerApi, ignoreMissing } from '../docker/client.ts'
import { ensureImage } from '../docker/ensure-image.ts'
import { findContainer, listContainers } from './containers.ts'
import { importDatabase } from './database-import.ts'
import { importPath, volumeName } from './names.ts'
import { whileRestoring } from './restore-lock.ts'
import { importVolume } from './volume-backups.ts'
import { ensureVolume } from './volumes.ts'

const HELPER = 'busybox:stable'
const ETC = '/etc/dokploy'
const BACKUPS = '/var/backups/nkserv'
const CORE = ['dokploy', 'dokploy-postgres', 'dokploy-redis']
const PROXY = 'dokploy-traefik'
const LEGACY_SECRET = 'better-auth-secret-123456789'

const run = async (...args: string[]) => (await promisify(execFile)('docker', args, { maxBuffer: 1 << 28 })).stdout.trim()
const lines = (text: string) => text.split('\n').filter(Boolean)
const quiet = (work: Promise<unknown>) => work.catch(() => undefined)

// --- Lecture

/** Un service Swarm, ou un simple conteneur du même nom dans les installations plus anciennes. */
async function coreContainer(name: string): Promise<string | undefined> {
  const [service] = lines(await run('ps', '-q', '--filter', `label=com.docker.swarm.service.name=${name}`))
  return service ?? lines(await run('ps', '-q', '--filter', `name=^/?${name}$`))[0]
}

const TABLES = [
  'user',
  'account',
  'organization',
  'member',
  'two_factor',
  'project',
  'environment',
  'application',
  'compose',
  'postgres',
  'mysql',
  'mariadb',
  'mongo',
  'redis',
  'libsql',
  'mount',
  'domain',
  'redirect',
  'security',
  'port',
  'schedule',
  'backup',
  'volume_backup',
  'destination',
  'registry',
  'git_provider',
  'github',
  'gitlab',
  'gitea',
  'certificate',
  'notification',
  'slack',
  'discord',
  'server',
  'webServerSettings',
]

/** Les clés de chiffrement de Dokploy ne quittent pas l'agent : seules les valeurs lisibles sont rendues. */
async function decryptionKeys(): Promise<Buffer[]> {
  const derive = (secret: string) => createHmac('sha256', secret).update('dokploy:db-encryption:v1').digest()
  const keys: Buffer[] = []
  const container = await coreContainer('dokploy')
  if (container) {
    const script =
      'for n in ENCRYPTION_KEY BETTER_AUTH_SECRET; do eval "v=\\${$n:-}; f=\\${${n}_FILE:-}"; ' +
      '[ -z "$v" ] || printf "%s\\n" "$v"; [ -z "$f" ] || { cat "$f"; echo; }; done'
    for (const secret of lines(await run('exec', container, 'sh', '-c', script))) keys.push(derive(secret.trim()))
  }
  keys.push(derive(LEGACY_SECRET))
  const restored = await readFile(join(ETC, 'encryption.key'), 'utf8').catch(() => '')
  for (const line of lines(restored)) if (/^[0-9a-f]{64}$/.test(line.trim())) keys.push(Buffer.from(line.trim(), 'hex'))
  return keys
}

export function decryptDokploy(value: string, keys: Buffer[]): string {
  const payload = Buffer.from(value.slice('enc:v1:'.length), 'base64')
  for (const key of keys)
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, payload.subarray(0, 12), { authTagLength: 16 })
      decipher.setAuthTag(payload.subarray(12, 28))
      return Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]).toString('utf8')
    } catch {
      // Clé suivante.
    }
  throw new Error('Des variables de Dokploy sont chiffrées et sa clé est introuvable : démarrer Dokploy, puis recommencer')
}

type Rows = Record<string, any>[]

async function readTables(container: string): Promise<Record<string, Rows>> {
  const psql = (sql: string) => run('exec', container, 'psql', '-U', 'dokploy', '-d', 'dokploy', '-AtX', '-c', sql)
  const present = new Set(lines(await psql("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")))
  const keys = await decryptionKeys()
  const tables: Record<string, Rows> = {}
  for (const table of TABLES) {
    if (!present.has(table)) {
      tables[table] = []
      continue
    }
    tables[table] = JSON.parse(await psql(`SELECT coalesce(json_agg(t), '[]') FROM "${table}" t`), (_key, value) =>
      typeof value === 'string' && value.startsWith('enc:v1:') ? decryptDokploy(value, keys) : value,
    )
  }
  return tables
}

/** Mo, depuis « 12.5MiB / 1GiB ». */
export function memoryMb(text: string): number {
  const match = /^([\d.]+)\s*([KMG]?)i?B/i.exec(text.trim())
  if (!match) return 0
  return Number(match[1]) * { '': 1 / 1048576, K: 1 / 1024, M: 1, G: 1024 }[match[2]!.toUpperCase() as '' | 'K' | 'M' | 'G']
}

export type Runtime = { running: number; memoryMb: number; image?: string; units: Record<string, number> }

/** Ce qui tourne vraiment, par nom réseau de Dokploy : mémoire occupée et image en service. */
async function readRuntime(): Promise<Record<string, Runtime>> {
  const labels = ['swarm.service.name', 'stack.namespace', 'compose.project', 'compose.service']
  const format = ['{{.ID}}', '{{.Image}}', ...labels.map((label) => `{{.Label "com.docker.${label}"}}`)].join('\t')
  const usage = new Map(
    lines(await run('stats', '--no-stream', '--format', '{{.ID}}\t{{.MemUsage}}')).map((line) => {
      const [id, used] = line.split('\t')
      return [id!, memoryMb(used!)]
    }),
  )
  const found: Record<string, Runtime> = {}
  for (const line of lines(await run('ps', '--format', format))) {
    const [id, image, service, stack, project, unit] = line.split('\t')
    const name = stack || service || project
    if (!name) continue
    const entry = (found[name] ??= { running: 0, memoryMb: 0, image, units: {} })
    const used = Math.ceil(usage.get(id!) ?? 0)
    entry.running++
    entry.memoryMb = Math.max(entry.memoryMb, used)
    const part = stack ? service!.slice(stack.length + 1) : unit
    if (part) entry.units[part] = Math.max(entry.units[part] ?? 0, used)
  }
  return found
}

/** Dokploy est-il sur cette machine, et dans quel état ? */
export async function dokployState() {
  const services = lines(await quiet(run('service', 'ls', '--format', '{{.Name}}')).then((out) => String(out ?? '')))
  const containers = lines(await run('ps', '-a', '--format', '{{.Names}}'))
  const known = [...services, ...containers]
  const saved = await savedStop()
  return {
    present: [...CORE, PROXY].some((name) => known.includes(name)),
    readable: !!(await coreContainer('dokploy-postgres')),
    stopped: !!saved,
    proxyPort: agentConfig.proxy.port,
  }
}

export async function dokployRead(_params: unknown, emit: (data: unknown) => void) {
  const container = await coreContainer('dokploy-postgres')
  if (!container) throw new Error('La base de Dokploy ne tourne pas sur ce serveur')
  const tables = await readTables(container)
  // Table par table : un seul message pourrait dépasser la taille acceptée.
  for (const [table, rows] of Object.entries(tables))
    for (let at = 0; at < rows.length; at += 50) emit({ table, rows: rows.slice(at, at + 50) })
  return { runtime: await readRuntime() }
}

/** Taille des données d'un service, et ses volumes quand seul Docker les connaît. */
export async function dokployMeasure(params: { sources: Source[]; project?: string }) {
  await ensureImage(HELPER)
  const data = params.project ? await projectVolumes(params.project) : []
  const sources = params.project ? data.map((entry) => entry.source) : params.sources
  const sizes: { usedMb: number; error?: string }[] = []
  for (const source of sources)
    sizes.push(
      await measure(source).then(
        (usedMb) => ({ usedMb }),
        (error) => ({ usedMb: 0, error: String(error.message).trim().split('\n').at(-1) }),
      ),
    )
  return { data, sizes }
}

// --- Copie

const TALLY = (path: string) =>
  `find ${path} | wc -l; find ${path} -type f -exec stat -c %s {} + | awk '{n+=$1} END {printf "%.0f\\n", n}'`

type VolumeCopy = {
  serviceId: string
  userId: string
  volumeId: string
  sizeMb: number
  source: Source
  /** La source est arrêtée : le nombre de fichiers et leur taille doivent être identiques. */
  verify: boolean
}

/** De volume à volume, sans passer par le réseau ni par un fichier intermédiaire. La source est montée en lecture seule. */
export async function dokployCopyVolume(params: VolumeCopy) {
  const { type, from } = params.source
  if (/[,"\n]/.test(from)) throw new Error(`source illisible : ${from}`)
  if (type === 'volume') await run('volume', 'inspect', from)
  else if (!(await stat(from).catch(() => null))?.isDirectory()) throw new Error(`${from} n'est pas un dossier`)
  await ensureImage(HELPER)
  await ensureVolume(params.volumeId, params.sizeMb, { 'nkserv.user': params.userId, 'nkserv.service': params.serviceId })
  return whileRestoring(params.serviceId, async () => {
    const running = await listContainers(params.serviceId, false)
    for (const { Id } of running) await dockerApi('POST', `/containers/${Id}/stop?t=20`).catch(ignoreMissing)
    try {
      const out = await run(
        'run',
        '--rm',
        '--network',
        'none',
        '--label',
        `nkserv.helper=${params.volumeId}`,
        '--mount',
        `type=${type},src=${from},dst=/source,readonly`,
        '--mount',
        `type=volume,src=${volumeName(params.volumeId)},dst=/volume`,
        HELPER,
        'sh',
        '-c',
        `set -e; find /volume -mindepth 1 -delete; cp -a /source/. /volume/; ${TALLY('/source')}; ${TALLY('/volume')}`,
      )
      const [files, bytes, copiedFiles, copiedBytes] = lines(out).map(Number)
      if (params.verify && (files !== copiedFiles || bytes !== copiedBytes))
        throw new Error(`copie incomplète de ${from} : ${copiedFiles} éléments sur ${files}, ${copiedBytes} octets sur ${bytes}`)
      return { bytes: copiedBytes ?? 0 }
    } finally {
      for (const { Id } of running) await dockerApi('POST', `/containers/${Id}/start`).catch(ignoreMissing)
    }
  })
}

const PG_COUNT =
  "SELECT count(*), coalesce(sum((xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', schemaname, tablename), false, true, '')))[1]::text::bigint), 0) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema')"

type DatabaseCopy = {
  serviceId: string
  userId: string
  volumeId: string
  sizeMb: number
  host: string
  database: NonNullable<Plan['database']>
  verify: boolean
}

/** Remplace le contenu de la base de nkserv par celui de la base de Dokploy, qui reste en marche et intacte. */
export async function dokployCopyDatabase(params: DatabaseCopy) {
  // Arrêtée dans Dokploy, une base a quand même des données : elle est réveillée le temps de la lire.
  const asleep = (await servicesOf([params.host])).find(({ name, wanted }) => name === params.host && !wanted)
  if (!asleep) return copyDatabase(params)
  await run('service', 'scale', `${params.host}=1`)
  try {
    return await copyDatabase(params)
  } finally {
    await scale(params.host, 0)
    await waitStopped([params.host])
  }
}

async function copyDatabase(params: DatabaseCopy) {
  const plan = { host: params.host, database: params.database } as Plan
  const { engine, name } = params.database
  const source = await containerOf(params.host)
  const notes: string[] = []
  let bytes = 0
  const save = async (stream: AsyncIterable<Buffer>) => {
    const importId = randomUUID()
    const file = importPath(importId)
    await mkdir(dirname(file), { recursive: true })
    try {
      await pipeline(stream, createWriteStream(file, { mode: 0o600 }))
      const { size } = await stat(file)
      if (!size) throw new Error('export vide')
      bytes += size
    } catch (error) {
      await rm(file, { force: true })
      throw error
    }
    return importId
  }
  if (engine === 'redis') {
    const importId = await save(await redisArchive(plan))
    await importVolume({ ...params, importId })
    return { bytes, notes }
  }
  for (const { open } of await dumps(plan))
    await importDatabase({ serviceId: params.serviceId, engine, importId: await save(open()) })
  const target = await findContainer(params.serviceId)
  if (engine === 'postgres') {
    const from = (sql: string, base: string) =>
      run('exec', source, 'sh', '-c', 'exec psql -AtX -U "$POSTGRES_USER" -d "$1" -c "$2"', 'sh', base, sql)
    const to = (sql: string, base: string) => run('exec', target, 'psql', '-AtX', '-U', 'postgres', '-d', base, '-c', sql)
    const others = lines(await from("SELECT datname FROM pg_database WHERE NOT datistemplate AND datname <> 'postgres'", name))
    for (const extra of others.filter((entry) => entry !== name)) {
      await run('exec', target, 'dropdb', '-U', 'postgres', '--if-exists', '--force', extra)
      await run('exec', target, 'createdb', '-U', 'postgres', extra)
      await pipe(
        ['exec', source, 'sh', '-c', 'exec pg_dump -Fc --no-owner --no-acl -U "$POSTGRES_USER" "$1"', 'sh', extra],
        ['exec', '-i', target, 'pg_restore', '-U', 'postgres', '-d', extra, '--no-owner', '--no-acl', '--exit-on-error'],
      )
      notes.push(`base supplémentaire « ${extra} » reprise dans le même serveur`)
    }
    const roles = lines(
      await from("SELECT rolname FROM pg_roles WHERE rolname !~ '^pg_' AND rolname NOT IN ('postgres', current_user)", name),
    )
    if (roles.length) notes.push(`comptes PostgreSQL créés à la main, à refaire : ${roles.join(', ')}`)
    if (params.verify) compare(await from(PG_COUNT, name), await to(PG_COUNT, 'app'), 'tables et lignes')
  } else if (engine === 'mysql' || engine === 'mariadb') {
    const [variable, dump, client] = engine === 'mysql' ? ['MYSQL', 'mysqldump', 'mysql'] : ['MARIADB', 'mariadb-dump', 'mariadb']
    const sql = (container: string, query: string, base = '') =>
      run(
        'exec',
        container,
        'sh',
        '-c',
        `MYSQL_PWD="$${variable}_ROOT_PASSWORD" exec ${client} -uroot -N -B $1 -e "$2"`,
        'sh',
        base,
        query,
      )
    const system = "'mysql','sys','information_schema','performance_schema'"
    const others = lines(
      await sql(source, `SELECT schema_name FROM information_schema.schemata WHERE schema_name NOT IN (${system})`),
    )
    for (const extra of others.filter((entry) => entry !== name)) {
      await pipe(
        [
          'exec',
          source,
          'sh',
          '-c',
          `MYSQL_PWD="$${variable}_ROOT_PASSWORD" exec ${dump} -uroot --single-transaction --routines --triggers --add-drop-database --databases "$1"`,
          'sh',
          extra,
        ],
        ['exec', '-i', target, 'sh', '-c', `MYSQL_PWD="$${variable}_ROOT_PASSWORD" exec ${client} -uroot`],
      )
      notes.push(`base supplémentaire « ${extra} » reprise dans le même serveur`)
    }
    if (params.verify) {
      const count = async (container: string, base: string) => {
        const tables = lines(
          await sql(
            container,
            `SELECT table_name FROM information_schema.tables WHERE table_schema = '${base}' AND table_type = 'BASE TABLE' ORDER BY 1`,
          ),
        )
        if (!tables.length) return '0'
        return sql(container, tables.map((table) => `SELECT count(*) FROM \`${table}\``).join('; '), base)
      }
      compare(await count(source, name), await count(target, 'app'), 'nombre de lignes')
    }
  }
  return { bytes, notes }
}

function compare(expected: string, found: string, what: string) {
  if (expected !== found) throw new Error(`copie incomplète, ${what} : ${found.slice(0, 60)} au lieu de ${expected.slice(0, 60)}`)
}

/** Relie deux commandes docker. L'échec de l'une ou l'autre est une erreur. */
async function pipe(from: string[], to: string[]) {
  const source = spawn('docker', from, { stdio: ['ignore', 'pipe', 'pipe'] })
  const target = spawn('docker', to, { stdio: ['pipe', 'ignore', 'pipe'] })
  const ended = (child: typeof source | typeof target) =>
    new Promise<void>((resolve, reject) => {
      let error = ''
      child.stderr!.on('data', (chunk) => (error = (error + chunk).slice(-400)))
      child.on('error', reject)
      child.on('close', (code) => (code ? reject(new Error(error.trim() || `docker a échoué (code ${code})`)) : resolve()))
    })
  await Promise.all([ended(source), ended(target), pipeline(source.stdout, target.stdin)])
}

/** Garde l'image qui tourne dans Dokploy, sous un nom réservé à ce service : elle ne dépend plus d'un dépôt. */
export async function dokployKeepImage(params: { host: string; serviceId: string }) {
  const image = (
    await run('service', 'inspect', '--format', '{{.Spec.TaskTemplate.ContainerSpec.Image}}', params.host).catch(() => '')
  ).split('@')[0]!
  if (!image) throw new Error('aucune image de Dokploy pour ce service')
  const tag = `nkserv/repris:${params.serviceId}`
  await run('tag', image, tag)
  return { image: tag }
}

// --- Arrêt, retour et retrait

type Saved = { services: Record<string, number>; containers: string[]; proxy: boolean }
const stateFile = () => join(agentConfig.stateDir, 'dokploy.json')
const savedStop = async (): Promise<Saved | undefined> =>
  readFile(stateFile(), 'utf8').then(
    (text) => JSON.parse(text),
    () => undefined,
  )

const SERVICE = `{{.Spec.Name}}\t{{with .Spec.Mode.Replicated}}{{.Replicas}}{{end}}\t{{index .Spec.Labels "com.docker.stack.namespace"}}`
const allServices = async () => {
  const ids = lines(await run('service', 'ls', '-q'))
  if (!ids.length) return []
  return lines(await run('service', 'inspect', '--format', SERVICE, ...ids)).map((line) => {
    const [name, replicas, stack] = line.split('\t')
    return { name: name!, wanted: Number(replicas) || 0, stack: stack ?? '' }
  })
}
const servicesOf = async (hosts: string[]) =>
  (await allServices()).filter(({ name, stack }) => hosts.includes(name) || (stack && hosts.includes(stack)))
const containersOf = async (host: string, all: boolean) =>
  lines(await run('ps', ...(all ? ['-aq'] : ['-q']), '--filter', `label=com.docker.compose.project=${host}`))

const scale = (name: string, count: number) => run('service', 'scale', '--detach', `${name}=${count}`)

/** Attend que les conteneurs aient vraiment fini d'écrire : une copie prise avant serait fausse. */
async function waitStopped(names: string[]) {
  for (let attempt = 0; attempt < 90; attempt++) {
    const counts = await Promise.all(
      names.map((name) => run('ps', '-q', '--filter', `label=com.docker.swarm.service.name=${name}`)),
    )
    if (counts.every((out) => !out)) return
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  throw new Error('des services de Dokploy ne s’arrêtent pas')
}

/** Un service qui ne démarre plus n'empêche pas les autres de revenir. */
async function waitRunning(names: string[]) {
  for (let attempt = 0; attempt < 45; attempt++) {
    const counts = await Promise.all(
      names.map((name) =>
        run('ps', '-q', '--filter', 'status=running', '--filter', `label=com.docker.swarm.service.name=${name}`),
      ),
    )
    if (counts.every(Boolean)) return
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
}

/** Arrête sans rien supprimer, en notant ce qui tournait : tout peut être relancé à l'identique. */
export async function dokployStop(params: { hosts: string[]; proxy: boolean }) {
  const saved = (await savedStop()) ?? { services: {}, containers: [], proxy: false }
  const services = await servicesOf(params.hosts)
  const containers = (await Promise.all(params.hosts.map((host) => containersOf(host, false)))).flat()
  // Un second passage ne remplace pas l'état d'origine par des zéros.
  for (const { name, wanted } of services) if (wanted) saved.services[name] ??= wanted
  saved.containers = [...new Set([...saved.containers, ...containers])]
  saved.proxy ||= params.proxy
  await mkdir(agentConfig.stateDir, { recursive: true })
  await writeFile(stateFile(), JSON.stringify(saved), { mode: 0o600 })
  for (const { name, wanted } of services) if (wanted) await scale(name, 0)
  if (containers.length) await run('stop', '-t', '30', ...containers)
  await waitStopped(services.map(({ name }) => name))
  if (params.proxy) {
    await quiet(promisify(execFile)('systemctl', ['stop', 'dokploy-traefik.timer']))
    // Sans quoi un redémarrage de la machine lui rendrait les ports 80 et 443.
    await quiet(run('update', '--restart=no', PROXY))
    await quiet(run('stop', '-t', '10', PROXY))
    if ((await servicesOf([PROXY])).length) {
      saved.services[PROXY] ??= 1
      await writeFile(stateFile(), JSON.stringify(saved), { mode: 0o600 })
      await scale(PROXY, 0)
      await waitStopped([PROXY])
    }
  }
  return { ok: true }
}

/** Remet Dokploy comme avant l'arrêt. */
export async function dokployStart() {
  const saved = await savedStop()
  if (!saved) return { ok: true }
  const order = (name: string) => (CORE.includes(name) ? CORE.length - CORE.indexOf(name) : 0)
  for (const [name, count] of Object.entries(saved.services).toSorted(([a], [b]) => order(b) - order(a))) await scale(name, count)
  if (saved.containers.length) await run('start', ...saved.containers)
  if (saved.proxy) {
    await quiet(run('update', '--restart=always', PROXY))
    if (!saved.services[PROXY]) await run('start', PROXY)
    await quiet(promisify(execFile)('systemctl', ['start', 'dokploy-traefik.timer']))
  }
  // « Revenu » veut dire que les sites tournent, pas seulement qu'on le leur a demandé.
  await waitRunning(Object.keys(saved.services))
  await rm(stateFile(), { force: true })
  return { ok: true }
}

/** Les certificats déjà délivrés suivent : pas de coupure HTTPS, ni de nouvelle demande pour chaque domaine. */
export async function dokployCertificates() {
  const text = await readFile(join(ETC, 'traefik', 'dynamic', 'acme.json'), 'utf8').catch(() => '')
  if (!text.trim()) return { count: 0 }
  const from = Object.values(JSON.parse(text) as Record<string, any>).filter((entry) => entry?.Certificates?.length)
  if (!from.length) return { count: 0 }
  await ensureImage(HELPER)
  const volume = ['--mount', 'type=volume,src=nkserv-acme,dst=/acme']
  const current = await run('run', '--rm', ...volume, HELPER, 'sh', '-c', 'cat /acme/acme.json 2>/dev/null || true')
  const all = current ? JSON.parse(current) : {}
  const own = (all.le ??= {})
  own.Account ??= from[0]!.Account
  own.Certificates ??= []
  const known = new Set(own.Certificates.map((entry: any) => entry.domain?.main))
  const added = from.flatMap((entry) => entry.Certificates).filter((entry: any) => !known.has(entry.domain?.main))
  own.Certificates.push(...added)
  await new Promise<void>((resolve, reject) => {
    const script = 'umask 077; cat > /acme/acme.new && mv /acme/acme.new /acme/acme.json'
    const child = spawn('docker', ['run', '--rm', '-i', ...volume, HELPER, 'sh', '-c', script], {
      stdio: ['pipe', 'ignore', 'ignore'],
    })
    child.on('error', reject)
    child.on('close', (code) => (code ? reject(new Error('certificats non repris')) : resolve()))
    child.stdin.end(JSON.stringify(all, null, 2))
  })
  return { count: added.length }
}

/** Une copie de la base de Dokploy et de ses réglages, à garder même après son retrait. */
export async function dokployArchive() {
  const container = await coreContainer('dokploy-postgres')
  if (!container) throw new Error('La base de Dokploy ne tourne pas : impossible de l’archiver')
  await mkdir(BACKUPS, { recursive: true, mode: 0o700 })
  const base = join(BACKUPS, `dokploy-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}`)
  const child = spawn('docker', ['exec', container, 'pg_dump', '-U', 'dokploy', '-Fc', 'dokploy'], {
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  const closed = new Promise<number | null>((resolve, reject) => child.on('error', reject).on('close', resolve))
  await pipeline(child.stdout, createWriteStream(`${base}.dump`, { mode: 0o600 }))
  if (await closed) throw new Error('archive de la base de Dokploy impossible')
  // Sans la clé, les variables de l'archive resteraient illisibles.
  const keys = (await decryptionKeys()).map((key) => key.toString('hex')).join('\n')
  await writeFile(`${base}.key`, `${keys}\n`, { mode: 0o600 })
  if (existsSync(ETC)) {
    await promisify(execFile)('tar', [
      '-czf',
      `${base}-etc.tar.gz`,
      '-C',
      ETC,
      '--exclude=./logs',
      '--exclude=./applications',
      '--exclude=./monitoring',
      '--exclude=./volume-backups',
      '.',
    ])
    // Elle contient les clés des certificats.
    await chmod(`${base}-etc.tar.gz`, 0o600)
  }
  return { path: base }
}

type Removal = { hosts: string[]; volumes: string[]; erase: boolean }

/** Retire Dokploy et les services nommés. Ce qui n'est pas cité n'est jamais touché, mais signalé. */
export async function dokployRemove(params: Removal) {
  const left: string[] = []
  const attempt = async (what: string, work: Promise<unknown>) => {
    await work.catch((error) => {
      if (!/no such|not found|n'existe pas/i.test(error.message))
        left.push(`${what} : ${error.message.trim().split('\n').at(-1)}`)
    })
  }
  const services = await servicesOf([...params.hosts, ...CORE, PROXY])
  for (const { name } of services) await attempt(name, run('service', 'rm', name))
  await quiet(waitStopped(services.map(({ name }) => name)))
  for (const host of params.hosts) for (const id of await containersOf(host, true)) await attempt(host, run('rm', '-f', id))
  for (const name of [...CORE, PROXY]) await attempt(name, run('rm', '-f', name))
  for (const unit of ['dokploy-traefik.timer', 'dokploy-traefik.service']) {
    const file = `/etc/systemd/system/${unit}`
    if (!existsSync(file)) continue
    await quiet(promisify(execFile)('systemctl', ['disable', '--now', unit]))
    await rm(file, { force: true })
  }
  await quiet(promisify(execFile)('systemctl', ['daemon-reload']))
  for (const secret of ['dokploy_postgres_password', 'dokploy_auth_secret']) await attempt(secret, run('secret', 'rm', secret))
  for (const host of params.hosts)
    for (const id of lines(await run('network', 'ls', '-q', '--filter', `label=com.docker.compose.project=${host}`)))
      await attempt(`réseau de ${host}`, run('network', 'rm', id))
  // D'autres conteneurs y sont peut-être encore : Docker refuse alors, et c'est signalé.
  await attempt('réseau dokploy-network', run('network', 'rm', 'dokploy-network'))
  if (params.erase) {
    for (const volume of [
      ...params.volumes,
      'dokploy',
      'dokploy-postgres',
      'dokploy-postgres-database',
      'dokploy-redis',
      'redis-data-volume',
    ])
      await attempt(`volume ${volume}`, run('volume', 'rm', volume))
    await rm(ETC, { recursive: true, force: true })
  }
  for (const image of lines(await run('image', 'ls', '--format', '{{.Repository}}:{{.Tag}}')))
    if (image.startsWith('dokploy/')) await quiet(run('image', 'rm', image))
  // Swarm ne servait qu'à Dokploy s'il ne reste ni service, ni réseau à lui, ni autre machine.
  const [others, nodes] = [await quiet(allServices()), await quiet(run('node', 'ls', '-q'))]
  const networks = lines(await run('network', 'ls', '--filter', 'scope=swarm', '--format', '{{.Name}}'))
  const free = Array.isArray(others) && !others.length && networks.every((name) => name === 'ingress')
  if (free && lines(String(nodes ?? '')).length === 1) await quiet(run('swarm', 'leave', '--force'))
  await rm(stateFile(), { force: true })
  return { left }
}
