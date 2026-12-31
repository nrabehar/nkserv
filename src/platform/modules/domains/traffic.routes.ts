// Page de maintenance et adresse principale d'un service : effet immédiat, sans redéploiement.
import type { FastifyInstance } from 'fastify'
import { queryMany, queryOne } from '../../core/database.ts'
import { type ApiRequest } from '../../core/http.ts'
import { findOwned, findShared } from '../../core/ownership.ts'
import { badRequest, parseString, UUID_TEXT } from '../../core/validation.ts'
import { parseRedirects } from './redirects.ts'
import { audit } from '../audit/audit.service.ts'

export async function trafficRoutes(app: FastifyInstance) {
  app.put<ApiRequest>('/api/services/:id/maintenance', async (req) => {
    const service = await findShared('services', req.params.id, req.user.id, 'developer')
    const body = req.body ?? {}
    // Chaque champ absent reste tel quel ; vide, il revient au texte d'origine.
    const text = (value: unknown, label: string, max: number) =>
      value === undefined ? undefined : String(value).trim() ? parseString(value, label, max) : null
    const changes = {
      maintenance: typeof body.enabled === 'boolean' ? body.enabled : undefined,
      maintenance_title: text(body.title, 'Titre', 80),
      maintenance_message: text(body.message, 'Message', 500),
    }
    const entries = Object.entries(changes).filter(([, value]) => value !== undefined)
    if (entries.length) {
      const set = entries.map(([column], index) => `${column} = $${index + 2}`).join(', ')
      await queryMany(`UPDATE services SET ${set} WHERE id = $1`, [service.id, ...entries.map(([, value]) => value)])
    }
    await audit(req, 'service.maintenance', service.id, { active: changes.maintenance })
    return { ok: true }
  })

  app.put<ApiRequest>('/api/services/:id/redirects', async (req) => {
    const service = await findShared('services', req.params.id, req.user.id, 'developer')
    const redirects = parseRedirects(req.body?.redirects)
    await queryMany('UPDATE services SET redirects = $2 WHERE id = $1', [service.id, JSON.stringify(redirects)])
    await audit(req, 'service.redirections', service.id, { nombre: redirects.length })
    return { ok: true }
  })

  app.put<ApiRequest>('/api/services/:id/main-domain', async (req) => {
    const service = await findOwned('services', req.params.id, req.user.id)
    const wanted = req.body?.domainId ? String(req.body.domainId) : null
    if (
      wanted &&
      !(
        UUID_TEXT.test(wanted) &&
        (await queryOne('SELECT 1 FROM domains WHERE id = $1 AND service_id = $2 AND verified', [wanted, service.id]))
      )
    )
      badRequest('Choisir une adresse vérifiée de ce service')
    await queryMany('UPDATE services SET main_domain = $2 WHERE id = $1', [service.id, wanted])
    await audit(req, 'domaine.principal', service.id)
    return { ok: true }
  })
}
