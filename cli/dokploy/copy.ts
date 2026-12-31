// Lecture des données sur le serveur Dokploy, par la commande docker. Rien n'y est écrit, arrêté ni supprimé.
import { execFile, spawn } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { mkdir, mkdtemp, open, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { type Plan, slug, type Source } from './convert.ts'

const HELPER = 'busybox:stable'
const run = async (...args: string[]) => (await promisify(execFile)('docker', args, { maxBuffer: 1 << 26 })).stdout.trim()

/** `--mount` échoue si la source n'existe pas, là où `-v` la créerait. */
async function mount({ type, from }: Source): Promise<string[]> {
  if (/[,"\n]/.test(from)) throw new Error(`source illisible : ${from}`)
  if (type === 'volume') await run('volume', 'inspect', from)
  return ['--mount', `type=${type},src=${from},dst=/source,readonly`]
}

export const dockerReady = () => run('info', '--format', '{{.ServerVersion}}')

/** Les volumes d'un projet Compose déjà lancé par Dokploy. */
export async function projectVolumes(project: string): Promise<Plan['data']> {
  const format = '{{.Name}}\t{{.Label "com.docker.compose.volume"}}'
  const out = await run('volume', 'ls', '--filter', `label=com.docker.compose.project=${project}`, '--format', format)
  return out
    .split('\n')
    .map((line) => line.split('\t'))
    .filter(([from, name]) => from && name)
    .map(([from, name]) => ({ volume: slug(name!), source: { type: 'volume', from: from! } }))
}

/** Place occupée, en Mo. */
export async function measure(source: Source): Promise<number> {
  const out = await run('run', '--rm', '--network', 'none', ...(await mount(source)), HELPER, 'du', '-sm', '/source')
  return Number.parseInt(out, 10)
}

/** Sortie d'une commande docker, dont l'échec interrompt la lecture au lieu de passer pour une fin normale. */
async function* output(args: string[], env = process.env): AsyncGenerator<Buffer> {
  const child = spawn('docker', args, { env, stdio: ['ignore', 'pipe', 'pipe'] })
  let error = ''
  child.stderr.on('data', (chunk) => (error = (error + chunk).slice(-600)))
  const closed = new Promise<number | null>((resolve, reject) => child.on('error', reject).on('close', resolve))
  // L'erreur est relue plus bas, une fois la sortie terminée.
  closed.catch(() => {})
  try {
    yield* child.stdout as Readable & AsyncIterable<Buffer>
    const code = await closed
    if (code !== 0) throw new Error(error.trim() || `docker a échoué (code ${code})`)
  } finally {
    child.kill()
  }
}

export async function archive(source: Source): Promise<AsyncGenerator<Buffer>> {
  const args = ['run', '--rm', '--network', 'none', ...(await mount(source)), HELPER]
  // Un fichier monté seul ne peut pas devenir un volume.
  await run(...args, 'test', '-d', '/source').catch(() => {
    throw new Error(`${source.from} n'est pas un dossier`)
  })
  return output([...args, 'tar', '-czf', '-', '-C', '/source', '.'])
}

export async function containerOf(host: string): Promise<string> {
  const found = await run('ps', '-q', '--filter', `label=com.docker.swarm.service.name=${host}`)
  const id = found.split('\n')[0]
  if (!id) throw new Error('la base ne tourne pas sur ce serveur : la démarrer dans Dokploy, ou la reprendre sans --donnees')
  return id
}

/**
 * Le contenu d'un Redis, rangé comme nkserv l'attend : la base d'un journal « appendonly ».
 * Un simple dump.rdb serait ignoré par un Redis qui tient ce journal.
 */
export async function redisArchive(plan: Plan): Promise<AsyncGenerator<Buffer>> {
  const container = await containerOf(plan.host)
  const folder = await mkdtemp(join(tmpdir(), 'nkserv-redis-'))
  try {
    const journal = join(folder, 'appendonlydir')
    await mkdir(journal)
    const base = 'appendonly.aof.1.base.rdb'
    // Le mot de passe passe par l'environnement : les arguments d'une commande sont visibles sur le serveur.
    const env = { ...process.env, REDISCLI_AUTH: plan.database!.passwords[0] ?? '' }
    const args = ['exec', '-e', 'REDISCLI_AUTH', container, 'redis-cli', '--no-auth-warning', '--rdb', '-']
    await pipeline(output(args, env), createWriteStream(join(journal, base)))
    await checkRdb(join(journal, base))
    await writeFile(join(journal, 'appendonly.aof.manifest'), `file ${base} seq 1 type b\n`)
    const { stdout } = await promisify(execFile)('tar', ['-czf', '-', '-C', folder, 'appendonlydir'], {
      encoding: 'buffer',
      maxBuffer: 1 << 30,
    })
    return (async function* () {
      yield stdout
    })()
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}

/** Contrôle l'export, et retire le marqueur de fin que redis-cli laisse quand il écrit dans un tube. */
export async function checkRdb(path: string) {
  const file = await open(path, 'r+')
  try {
    const { size } = await file.stat()
    const read = async (length: number, at: number) =>
      (await file.read(Buffer.alloc(length), 0, length, at)).buffer.toString('latin1')
    // redis-cli peut finir sans erreur après un refus.
    if ((await read(5, 0)) !== 'REDIS') throw new Error('export Redis refusé')
    if (size > 60 && /^[0-9a-f]{40}$/.test(await read(40, size - 40))) await file.truncate(size - 40)
  } finally {
    await file.close()
  }
}

const MONGO = '--username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin'

/** Un ou plusieurs exports. Les identifiants sont lus dans l'environnement du conteneur, jamais en argument. */
export async function dumps(plan: Plan): Promise<{ label: string; open: () => AsyncGenerator<Buffer> }[]> {
  const { engine, name } = plan.database!
  const container = await containerOf(plan.host)
  const shell = (script: string, ...args: string[]) => output(['exec', container, 'sh', '-c', script, 'sh', ...args])
  if (engine === 'postgres')
    return [{ label: name, open: () => shell('exec pg_dump -Fc --no-owner --no-acl -U "$POSTGRES_USER" "$1"', name) }]
  if (engine === 'mysql' || engine === 'mariadb') {
    const [variable, tool] = engine === 'mysql' ? ['MYSQL', 'mysqldump'] : ['MARIADB', 'mariadb-dump']
    const script = `MYSQL_PWD="$${variable}_ROOT_PASSWORD" exec ${tool} -uroot --single-transaction --routines --triggers "$1"`
    return [{ label: name, open: () => shell(script, name) }]
  }
  if (engine === 'mongodb') {
    // Les bases internes portent les comptes : les reprendre écraserait ceux de nkserv.
    const list = 'print(db.adminCommand({listDatabases:1}).databases.map((d) => d.name).join("\\n"))'
    const names = await run('exec', container, 'sh', '-c', `mongosh --quiet ${MONGO} --eval "$1"`, 'sh', list)
    return names
      .split('\n')
      .map((entry) => entry.trim())
      .filter((entry) => entry && !['admin', 'config', 'local'].includes(entry))
      .map((entry) => ({ label: entry, open: () => shell(`exec mongodump --quiet ${MONGO} --db "$1" --archive --gzip`, entry) }))
  }
  return []
}
