import type { FastifyInstance } from 'fastify'
import { resolveTxt } from 'node:dns/promises'
import { config } from '../../core/config.ts'
import { randomToken, safeEqual } from '../../core/crypto.ts'
import { queryMany, queryOne, transaction } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { findOwned } from '../../core/ownership.ts'
import { badRequest } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { getUsage, lockUser } from '../quotas/quotas.service.ts'
import { parseHostname } from './hostname.ts'

export async function domainsRoutes(app: FastifyInstance) {
  // --- Domaines, volumes, sauvegardes
  app.post<ApiRequest>('/api/services/:id/domains', async (req) => {
    const service = await findOwned('services', req.params.id, req.user.id)
    const hostname = parseHostname(req.body?.hostname)
    const base = config.appsDomain
    const own = new URL(config.publicUrl).hostname
    if (hostname === base || hostname.endsWith('.' + base) || hostname === own) badRequest('Domaine réservé à la plateforme')
    const domain = await transaction(async (db) => {
      const { user, limits } = await lockUser(req.user.id, db)
      if ((await getUsage(user.id, db)).domains >= limits.domains)
        throw new HttpError(409, `Quota dépassé (domaines) : ${limits.domains} au maximum`)
      return (
        (await queryOne(
          'INSERT INTO domains(service_id, user_id, hostname, token) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING *',
          [service.id, user.id, hostname, 'nkserv-' + randomToken(24)],
          db,
        )) ?? badRequest('Domaine déjà ajouté')
      )
    })
    await audit(req, 'domaine.ajouter', domain.id, { domaine: hostname })
    return { id: domain.id, record: { name: `_nkserv.${hostname}`, value: domain.token } }
  })

  app.post<ApiRequest>('/api/domains/:id/verify', async (req) => {
    const domain = await findOwned('domains', req.params.id, req.user.id)
    const txt = await resolveTxt(`_nkserv.${domain.hostname}`).catch(() => [] as string[][])
    if (!domain.verified && !txt.some((t) => safeEqual(t.join(''), domain.token)))
      throw new HttpError(409, 'Enregistrement TXT introuvable. La propagation DNS peut prendre du temps.')
    if (!domain.verified)
      await transaction(async (db) => {
        // La preuve la plus récente l'emporte sur un ancien propriétaire.
        await db.query('UPDATE domains SET verified = false WHERE hostname = $1 AND verified', [domain.hostname])
        await db.query('UPDATE domains SET verified = true WHERE id = $1', [domain.id])
      })
    await audit(req, 'domaine.verifier', domain.id)
    return { ok: true }
  })

  app.delete<ApiRequest>('/api/domains/:id', async (req) => {
    const domain = await findOwned('domains', req.params.id, req.user.id)
    if (domain.platform) badRequest('Domaine fourni par la plateforme')
    await queryMany('DELETE FROM domains WHERE id = $1', [domain.id])
    await audit(req, 'domaine.supprimer', domain.id, { domaine: domain.hostname })
    return { ok: true }
  })
}
