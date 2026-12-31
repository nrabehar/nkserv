// Fichier Compose suivi dans un dépôt : relu avant chaque déploiement, avec les fichiers qu'il monte.
import { decrypt } from '../../core/crypto.ts'
import { queryMany, queryOne, type Row, transaction } from '../../core/database.ts'
import { badRequest } from '../../core/validation.ts'
import { config as platformConfig } from '../../core/config.ts'
import { repositoryToken } from '../git/connections.service.ts'
import { assertPublicGitUrl } from '../git/git-url.ts'
import { assertServiceFits, lockUser } from '../quotas/quotas.service.ts'
import { askAgent } from '../servers/agent-hub.ts'
import { type ComposeUnit, parseCompose } from './compose.parser.ts'
import { repositoryFile } from './repository-path.ts'
import { type ServiceFile } from './service.files.ts'
import { encryptJson, getServerId } from './service.helpers.ts'
import { addVolume, parseServiceInput } from './service.input.ts'

type RepositoryFile = { path: string; content: string }

export const followsRepository = (service: Row) => service.kind === 'compose' && !!service.config.composePath

/** Les fichiers lus, rangés là où chaque conteneur les attend. */
export function mountedFiles(composePath: string, units: ComposeUnit[], read: RepositoryFile[]): ServiceFile[] {
  return units.flatMap((unit) =>
    unit.binds.flatMap(({ from, path }) => {
      const source = repositoryFile(composePath, from)
      const found = read.flatMap((file) => {
        if (file.path === source) return [{ path, content: file.content, unit: unit.name }]
        const inside = source === '.' ? file.path : file.path.startsWith(`${source}/`) && file.path.slice(source.length + 1)
        return inside ? [{ path: `${path}/${inside}`, content: file.content, unit: unit.name }] : []
      })
      return found.length ? found : badRequest(`Compose : « ${from} » est absent ou vide dans le dépôt`)
    }),
  )
}

/** Relit le dépôt et enregistre ce qu'il demande, dans la limite des quotas. Renvoie le service à jour. */
export async function syncCompose(service: Row, ref?: string): Promise<Row> {
  if (!followsRepository(service)) return service
  const { url, branch, composePath } = service.config
  if (!platformConfig.allowPrivateGit) await assertPublicGitUrl(url)
  const serverId = await getServerId(service)
  const token = await repositoryToken(service)
  const { limits } = await transaction((db) => lockUser(service.user_id, db))
  const read = (paths: string[]) =>
    askAgent<RepositoryFile[]>(serverId, 'readRepository', {
      userId: service.user_id,
      url,
      ref: ref ?? branch,
      token,
      paths,
      limits,
    })
  const [file] = await read([composePath])
  if (!file) return badRequest(`Le fichier ${composePath} est absent de la branche ${branch}`)
  const env = service.env_enc ? JSON.parse(decrypt(service.env_enc)) : {}
  const units = parseCompose(file.content, { cpu: 0.25, memoryMb: 128, variables: env, repository: true })
  const wanted = [...new Set(units.flatMap((unit) => unit.binds.map((bind) => repositoryFile(composePath, bind.from))))]
  const files = wanted.length ? mountedFiles(composePath, units, await read(wanted)) : []

  return transaction(async (db) => {
    const { user, limits: current } = await lockUser(service.user_id, db)
    const latest = (await queryOne('SELECT * FROM services WHERE id = $1', [service.id], db)) ?? badRequest('Service supprimé')
    const input = parseServiceInput('compose', { compose: file.content }, latest)
    const known = await queryMany('SELECT name FROM volumes WHERE service_id = $1', [service.id], db)
    const fresh = input.volumes.filter((volume) => !known.some(({ name }) => name === volume.name))
    await assertServiceFits(db, user, current, {
      memoryMb: input.memoryMb,
      cpu: input.cpu,
      volumesMb: fresh.reduce((total, volume) => total + volume.sizeMb, 0),
      isNew: false,
      serviceId: service.id,
    })
    for (const volume of fresh) await addVolume(db, latest, volume)
    return (await queryOne(
      'UPDATE services SET config = $2, cpu = $3, memory_mb = $4, repository_files_enc = $5 WHERE id = $1 RETURNING *',
      [service.id, JSON.stringify(input.config), input.cpu, input.memoryMb, files.length ? encryptJson(files) : null],
      db,
    ))!
  })
}
