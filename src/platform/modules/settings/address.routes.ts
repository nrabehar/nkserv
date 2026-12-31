import type { FastifyInstance } from 'fastify'
import { config } from '../../core/config.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { audit } from '../audit/audit.service.ts'
import { followAddress } from '../dokploy/dokploy.service.ts'
import { addressPending, saveAddress, savedAddress, setDirectAccess } from './address.service.ts'

export async function addressRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req) => {
    if (req.user.role !== 'admin' || req.via !== 'session') throw new HttpError(403, 'Réservé à l’administrateur')
  })

  app.get('/api/admin/address', async (req) => ({
    url: config.publicUrl,
    appsDomain: config.appsDomain,
    serverIp: config.serverIp ?? null,
    domain: savedAddress()?.domain ?? '',
    pending: addressPending(),
    email: savedAddress()?.email ?? req.user.email,
    closeDirect: savedAddress()?.closeDirect ?? false,
    // L'accès direct ne se ferme que depuis le domaine : sinon on s'enfermerait dehors.
    viaDomain: req.headers.host === savedAddress()?.domain,
  }))

  app.put<ApiRequest>('/api/admin/address', async (req) => {
    await saveAddress(req.body ?? {})
    // GitHub ne doit pas retarder ni faire échouer le changement d'adresse.
    void followAddress().catch((error) => console.error('webhooks :', error.message))
    await audit(req, 'admin.domaine', String(req.body?.domain ?? ''))
    return { url: config.publicUrl, pending: addressPending() }
  })

  app.put<ApiRequest>('/api/admin/address/direct', async (req) => {
    const closed = req.body?.closed === true
    if (closed && req.headers.host !== savedAddress()?.domain) throw new HttpError(409, 'Ouvrez nkserv par son domaine')
    await setDirectAccess(closed)
    await audit(req, 'admin.acces-ip', closed ? 'fermé' : 'ouvert')
    return { ok: true }
  })
}
