// Sauvegardes des bases : un fichier par sauvegarde, nommé par identifiant.
import { createReadStream } from 'node:fs'
import { rm, stat } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { publicFetch } from '../../shared/public-fetch.ts'
import { agentConfig } from '../config.ts'
import { execInContainer } from '../docker/exec.ts'
import { findContainer } from './containers.ts'
import { backupPath } from './names.ts'
import { saveOutput } from './save-output.ts'

// Au premier démarrage, la base n'écoute le réseau qu'une fois prête : on l'attend deux minutes au plus.
const ready = (admin: string) => `for i in $(seq 60); do ${admin} -h127.0.0.1 -uroot ping >/dev/null 2>&1 && break; sleep 2; done`

// La taille annoncée marque la fin des données : l'entrée du conteneur n'a pas besoin d'être fermée.
const ENGINES: Record<string, { dump: string[]; restore: string }> = {
  postgres: {
    dump: ['pg_dump', '-U', 'postgres', '-Fc', 'app'],
    restore: 'head -c "$1" | pg_restore -U postgres -d app --clean --if-exists --single-transaction',
  },
  mysql: {
    dump: [
      'sh',
      '-c',
      `export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; ${ready('mysqladmin')}; exec mysqldump -uroot --single-transaction --routines --databases app`,
    ],
    restore: 'head -c "$1" | MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot',
  },
  mariadb: {
    dump: [
      'sh',
      '-c',
      `export MYSQL_PWD="$MARIADB_ROOT_PASSWORD"; ${ready('mariadb-admin')}; exec mariadb-dump -uroot --single-transaction --routines --databases app`,
    ],
    restore: 'head -c "$1" | MYSQL_PWD="$MARIADB_ROOT_PASSWORD" mariadb -uroot',
  },
  mongodb: {
    dump: [
      'sh',
      '-c',
      'exec mongodump --quiet --archive -u root -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --db app',
    ],
    restore:
      'head -c "$1" | mongorestore --quiet --archive --drop -u root -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin',
  },
}
const engineOf = (name: string) => {
  const engine = Object.hasOwn(ENGINES, name) ? ENGINES[name] : undefined
  if (!engine) throw new Error('Moteur sans sauvegarde')
  return engine
}

type Target = { serviceId: string; backupId: string; engine: string }

export const createBackup = async (params: Target & { maxMb: number }) =>
  saveOutput(await findContainer(params.serviceId), engineOf(params.engine).dump, backupPath(params.backupId), params.maxMb)

export async function restoreBackup(params: Target) {
  const file = backupPath(params.backupId)
  const { size } = await stat(file)
  const container = await findContainer(params.serviceId)
  const { code, err } = await execInContainer(container, ['sh', '-c', engineOf(params.engine).restore, 'sh', String(size)], {
    input: createReadStream(file),
  })
  if (code) throw new Error(`Restauration annulée : ${err.slice(-300)}`)
}

/** Envoie le fichier à une adresse signée par la plateforme. */
export async function uploadBackup(params: { backupId: string; url: string }) {
  const file = backupPath(params.backupId)
  const { size } = await stat(file)
  const headers = { 'content-length': String(size) }
  const body = createReadStream(file)
  // L'agent est hors du filtrage des sorties : l'adresse est contrôlée ici aussi. Les essais locaux y échappent.
  const response = agentConfig.allowPrivateGit
    ? await fetch(params.url, {
        method: 'PUT',
        redirect: 'manual',
        headers,
        body: Readable.toWeb(body) as ReadableStream,
        duplex: 'half',
      } as RequestInit)
    : await publicFetch(params.url, { method: 'PUT', headers, body })
  const answer = await response.text().catch(() => '')
  if (response.status >= 300) throw new Error(`Le stockage a répondu ${response.status} ${answer.slice(0, 200)}`)
}

export const removeBackup = (params: { backupId: string }) => rm(backupPath(params.backupId), { force: true })
