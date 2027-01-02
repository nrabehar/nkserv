import type { FastifyInstance } from 'fastify'
import { HttpError } from '../../core/errors.ts'
import type { ApiRequest } from '../../core/http.ts'
import { badRequest } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { analyse, goBack, overview, prepare, removeDokploy, repair, stopPrepare, switchOver } from './dokploy.service.ts'

const texts = (value: unknown) => (Array.isArray(value) ? value.map(String) : [])

export async function dokployRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req) => {
    if (req.user.role !== 'admin' || req.via !== 'session') throw new HttpError(403, 'Réservé à l’administrateur')
  })

  app.get('/api/admin/dokploy', async () => overview())
  app.get('/api/admin/dokploy/contenu', async () => analyse())

  app.post<ApiRequest>('/api/admin/dokploy/reprise', async (req) => {
    const owners = Object.entries(req.body?.owners ?? {}).map(([project, owner]) => [project, String(owner)])
    prepare(app, {
      planId: req.body?.planId ? String(req.body.planId) : undefined,
      owners: Object.fromEntries(owners),
      admins: texts(req.body?.admins),
    })
    await audit(req, 'dokploy.reprendre')
    return { ok: true }
  })

  app.post<ApiRequest>('/api/admin/dokploy/arret', async (req) => {
    await stopPrepare()
    await audit(req, 'dokploy.arreter')
    return { ok: true }
  })

  app.post<ApiRequest>('/api/admin/dokploy/bascule', async (req) => {
    switchOver(app, { force: req.body?.force === true })
    await audit(req, 'dokploy.basculer')
    return { ok: true }
  })

  app.post<ApiRequest>('/api/admin/dokploy/reparation', async (req) => {
    repair(app)
    await audit(req, 'dokploy.reparer')
    return { ok: true }
  })

  app.post<ApiRequest>('/api/admin/dokploy/retour', async (req) => {
    goBack(app)
    await audit(req, 'dokploy.revenir')
    return { ok: true }
  })

  app.post<ApiRequest>('/api/admin/dokploy/suppression', async (req) => {
    if (req.body?.confirm !== 'dokploy') badRequest('Tapez « dokploy » pour confirmer')
    await removeDokploy(app, { erase: req.body?.erase === true, force: req.body?.force === true })
    await audit(req, 'dokploy.supprimer', undefined, { donnees: req.body?.erase === true })
    return { ok: true }
  })
}
