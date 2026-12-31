import type { FastifyInstance, FastifyRequest } from 'fastify'
import { queryOne, type Row } from '../../core/database.ts'
import { type ApiRequest } from '../../core/http.ts'
import { findOwned } from '../../core/ownership.ts'
import { badRequest, parseInteger, parseString, UUID_TEXT } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { askAgent } from '../servers/agent-hub.ts'
import { assertNoActiveDeployment, getServerId } from '../services/service.helpers.ts'
import { BACKUP_ENGINES, createBackup } from './backups.service.ts'

const CHUNK_BYTES = 4 * 1048576

/** L'import remplace des données : réservé au propriétaire. */
export async function importRoutes(app: FastifyInstance) {
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: CHUNK_BYTES }, (_req, body, done) =>
    done(null, body),
  )

  const database = async (id: string, userId: string) => {
    const service = await findOwned('services', id, userId)
    if (!BACKUP_ENGINES.includes(service.config.engine)) badRequest('Import non disponible pour ce moteur')
    return service
  }
  const uploadId = (value: unknown) => (UUID_TEXT.test(String(value)) ? String(value) : badRequest('Envoi inconnu'))
  // Chaque envoi reste propre à son service, même si l'identifiant est deviné.
  const importKey = (serviceId: string, upload: string) => serviceId.slice(0, 18) + upload.slice(18)

  /** Un morceau de fichier, gardé par le serveur du service jusqu'à la demande d'import. */
  const receive = async (req: FastifyRequest<ApiRequest>, service: Row, maxMb: number) => {
    const chunk: unknown = req.body
    if (!Buffer.isBuffer(chunk)) badRequest('Morceau de fichier attendu')
    await askAgent(await getServerId(service), 'importChunk', {
      importId: importKey(service.id, uploadId((req.params as { upload?: string }).upload)),
      offset: parseInteger(Number((req.query as { offset?: string }).offset), 'Position', 0, Number.MAX_SAFE_INTEGER),
      data: (chunk as Buffer).toString('base64'),
      maxMb,
    })
    return { ok: true }
  }

  app.put<ApiRequest>('/api/services/:id/import/:upload', async (req) => {
    const service = await database(req.params.id, req.user.id)
    const volume = await queryOne('SELECT size_mb FROM volumes WHERE service_id = $1', [service.id])
    return receive(req, service, volume!.size_mb)
  })

  const ownVolume = async (id: string, userId: string) => {
    const volume = await findOwned('volumes', id, userId)
    const service = await findOwned('services', volume.service_id, userId)
    // Redis n'a pas d'export : ses fichiers sont ses données.
    if (BACKUP_ENGINES.includes(service.config.engine)) badRequest('Une base se remplit par son import, pas par ses fichiers')
    return { volume, service }
  }

  app.put<ApiRequest>('/api/volumes/:id/import/:upload', async (req) => {
    const { volume, service } = await ownVolume(req.params.id, req.user.id)
    return receive(req, service, volume.size_mb)
  })

  // Archive tar.gz du contenu. Elle remplace celui du volume, service arrêté le temps de la copie.
  app.post<ApiRequest>('/api/volumes/:id/import', async (req) => {
    const { volume, service } = await ownVolume(req.params.id, req.user.id)
    const importId = importKey(service.id, uploadId(req.body?.upload))
    await assertNoActiveDeployment(service.id)
    await audit(req, 'volume.importer', volume.id)
    await askAgent(await getServerId(service), 'importVolume', {
      serviceId: service.id,
      userId: service.user_id,
      volumeId: volume.id,
      sizeMb: volume.size_mb,
      importId,
    })
    return { ok: true }
  })

  app.post<ApiRequest>('/api/services/:id/import', async (req) => {
    const service = await database(req.params.id, req.user.id)
    const source = req.body?.upload
      ? { importId: importKey(service.id, uploadId(req.body.upload)) }
      : { url: parseString(req.body?.url, 'Adresse de la base', 500) }
    // L'import remplace des données : une sauvegarde permet de revenir en arrière.
    await createBackup(service)
    await audit(req, 'base.importer', service.id)
    await askAgent(await getServerId(service), 'importDatabase', {
      serviceId: service.id,
      engine: service.config.engine,
      ...source,
    })
    return { ok: true }
  })
}
