// Reprise d'une base existante : depuis son adresse, ou depuis un fichier d'export envoyé par morceaux.
import { createReadStream } from 'node:fs'
import { appendFile, mkdir, open, readdir, rm, stat, truncate } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { execInContainer } from '../docker/exec.ts'
import { findContainer } from './containers.ts'
import { importPath } from './names.ts'

const MB = 1048576
const busy = new Set<string>()

/** Un envoi abandonné ne reste pas sur le disque. */
async function sweep(directory: string) {
  for (const name of await readdir(directory)) {
    if (!name.endsWith('.import')) continue
    const file = join(directory, name)
    const info = await stat(file).catch(() => null)
    if (info && Date.now() - info.mtimeMs > 24 * 3600_000) await rm(file, { force: true })
  }
}

export async function importChunk(params: { importId: string; offset: number; data: string; maxMb: number }) {
  const file = importPath(params.importId)
  await mkdir(dirname(file), { recursive: true })
  const existing = (await stat(file).catch(() => null))?.size
  if (params.offset === 0) {
    await sweep(dirname(file))
    if (existing) await truncate(file)
  } else if (existing !== params.offset) throw new Error('Envoi interrompu : recommencer')
  const chunk = Buffer.from(params.data, 'base64')
  if (params.offset + chunk.length > params.maxMb * MB) {
    await rm(file, { force: true })
    throw new Error('Fichier plus grand que le volume de la base')
  }
  await appendFile(file, chunk, { mode: 0o600 })
}

// Le fichier source est préparé en entier avant de toucher à la base : une source injoignable ne change rien.
const PREPARE = 'set -e; f=$(mktemp); trap \'rm -f "$f"\' EXIT; '
const SQL_CLIENT = {
  mysql: { dump: 'mysqldump', client: 'mysql', root: 'MYSQL_ROOT_PASSWORD' },
  mariadb: { dump: 'mariadb-dump', client: 'mariadb', root: 'MARIADB_ROOT_PASSWORD' },
}

function parseSource(address: string, engine: string) {
  const url = new URL(address)
  const protocols = { postgres: ['postgres:', 'postgresql:'], mongodb: ['mongodb:', 'mongodb+srv:'] }[engine] ?? [
    'mysql:',
    'mariadb:',
  ]
  if (!protocols.includes(url.protocol)) throw new Error(`Adresse attendue : ${protocols[0]}//…`)
  const database = decodeURIComponent(url.pathname.slice(1))
  if (!/^[\w-]+$/.test(database)) throw new Error('L’adresse doit se terminer par le nom de la base')
  return { url, database }
}

/** Commande exécutée dans le conteneur de la base, qui reçoit le secret par l'environnement. */
function fromAddress(engine: string, address: string): { script: string; env: string[] } {
  const { url, database } = parseSource(address, engine)
  const env = [`SOURCE_URL=${address}`, `SOURCE_DB=${database}`]
  if (engine === 'postgres')
    return {
      env,
      script:
        PREPARE +
        'pg_dump -Fc --no-owner --no-acl -d "$SOURCE_URL" -f "$f"; ' +
        'pg_restore -U postgres -d app --no-owner --no-acl --clean --if-exists --single-transaction "$f"',
    }
  if (engine === 'mongodb')
    return {
      env,
      script:
        PREPARE +
        'mongodump --quiet --uri="$SOURCE_URL" --archive="$f"; ' +
        'mongorestore --quiet --archive="$f" --drop --nsFrom="$SOURCE_DB.*" --nsTo="app.*" ' +
        '-u root -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin',
    }
  const { dump, client, root } = SQL_CLIENT[engine as keyof typeof SQL_CLIENT]
  return {
    env: [
      ...env,
      `SOURCE_HOST=${url.hostname}`,
      `SOURCE_PORT=${url.port || 3306}`,
      `SOURCE_USER=${decodeURIComponent(url.username)}`,
      `SOURCE_PASSWORD=${decodeURIComponent(url.password)}`,
    ],
    script:
      PREPARE +
      `MYSQL_PWD="$SOURCE_PASSWORD" ${dump} -h "$SOURCE_HOST" -P "$SOURCE_PORT" -u "$SOURCE_USER" ` +
      '--single-transaction --routines "$SOURCE_DB" > "$f"; ' +
      `MYSQL_PWD="$${root}" ${client} -uroot app < "$f"`,
  }
}

/** Le format est reconnu à ses premiers octets : rien à choisir. */
function fromFile(engine: string, head: Buffer): string {
  const gzip = head[0] === 0x1f && head[1] === 0x8b
  const read = gzip ? 'head -c "$1" | gunzip -c' : 'head -c "$1"'
  if (engine === 'postgres') {
    if (head.subarray(0, 5).toString() === 'PGDMP')
      return 'head -c "$1" | pg_restore -U postgres -d app --no-owner --no-acl --clean --if-exists --single-transaction'
    return `${read} | psql -q -U postgres -d app -v ON_ERROR_STOP=1 --single-transaction`
  }
  if (engine === 'mongodb')
    return (
      `head -c "$1" | mongorestore --quiet --archive ${gzip ? '--gzip' : ''} --drop ` +
      '-u root -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin'
    )
  const { client, root } = SQL_CLIENT[engine as keyof typeof SQL_CLIENT]
  return `${read} | MYSQL_PWD="$${root}" ${client} -uroot app`
}

/** Au premier démarrage, une base répond en local, puis redémarre : elle n'est prête qu'une fois sur le réseau. */
const READY: Record<string, string> = {
  postgres: 'pg_isready -q -h 127.0.0.1 -U postgres',
  mysql: 'mysqladmin -h127.0.0.1 ping',
  mariadb: 'mariadb-admin -h127.0.0.1 ping',
  mongodb:
    'mongosh --quiet -u root -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --eval "db.adminCommand({ping:1})"',
}
async function waitReady(container: string, engine: string) {
  const check = `${READY[engine]} >/dev/null 2>&1`
  const script = `for i in $(seq 60); do ${check} && sleep 1 && ${check} && exit 0; sleep 2; done; exit 1`
  const { code } = await execInContainer(container, ['sh', '-c', script])
  if (code) throw new Error('La base n’est pas prête : réessayer dans un instant')
}

export async function importDatabase(params: { serviceId: string; engine: string; importId?: string; url?: string }) {
  if (!['postgres', 'mysql', 'mariadb', 'mongodb'].includes(params.engine)) throw new Error('Moteur sans import')
  if (busy.has(params.serviceId)) throw new Error('Un import est déjà en cours')
  busy.add(params.serviceId)
  const file = params.importId ? importPath(params.importId) : undefined
  try {
    const container = await findContainer(params.serviceId)
    await waitReady(container, params.engine)
    let result
    if (file) {
      const head = Buffer.alloc(5)
      const handle = await open(file)
      await handle.read(head, 0, 5, 0).finally(() => handle.close())
      const { size } = await stat(file)
      result = await execInContainer(container, ['sh', '-c', fromFile(params.engine, head), 'sh', String(size)], {
        input: createReadStream(file),
      })
    } else {
      const { script, env } = fromAddress(params.engine, String(params.url))
      result = await execInContainer(container, ['sh', '-c', script], { env })
    }
    if (result.code) {
      const password = params.url ? decodeURIComponent(new URL(params.url).password) : ''
      const detail = result.err.slice(-400)
      throw new Error(`Import arrêté : ${password ? detail.replaceAll(password, '***') : detail}`)
    }
  } finally {
    busy.delete(params.serviceId)
    if (file) await rm(file, { force: true })
  }
}
