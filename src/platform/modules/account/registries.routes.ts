import type { FastifyInstance } from 'fastify'
import { encrypt } from '../../core/crypto.ts'
import { queryMany, queryOne } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { findOwned } from '../../core/ownership.ts'
import { badRequest, parseString } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'

export async function registriesRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req) => {
    if (req.method !== 'GET' && req.via !== 'session') throw new HttpError(403, 'Action réservée à l’interface web')
  })

  app.get('/api/registries', async (req) =>
    queryMany('SELECT id, server, username FROM registries WHERE user_id = $1 ORDER BY server', [req.user.id]),
  )

  app.post<ApiRequest>('/api/registries', async (req) => {
    const server = parseString(req.body?.server, 'Registre', 200).toLowerCase()
    if (!/^[a-z0-9.-]+(:\d{1,5})?$/.test(server)) badRequest('Registre : nom de serveur attendu, par exemple ghcr.io')
    const row = await queryOne(
      `INSERT INTO registries(user_id, server, username, password_enc) VALUES ($1,$2,$3,$4)
       ON CONFLICT (user_id, server) DO UPDATE SET username = EXCLUDED.username, password_enc = EXCLUDED.password_enc RETURNING id`,
      [
        req.user.id,
        server,
        parseString(req.body?.username, 'Identifiant', 200),
        encrypt(parseString(req.body?.password, 'Jeton', 2000)),
      ],
    )
    await audit(req, 'registre.ajouter', row!.id)
    return { id: row!.id }
  })

  app.delete<ApiRequest>('/api/registries/:id', async (req) => {
    const registry = await findOwned('registries', req.params.id, req.user.id)
    await queryMany('DELETE FROM registries WHERE id = $1', [registry.id])
    await audit(req, 'registre.retirer', registry.id)
    return { ok: true }
  })
}
