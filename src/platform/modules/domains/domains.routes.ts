import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { resolveTxt } from 'node:dns/promises'
import { config } from '../../core/config.ts'
import { encrypt, randomToken, safeEqual } from '../../core/crypto.ts'
import { queryMany, queryOne, transaction } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { findOwned } from '../../core/ownership.ts'
import { badRequest } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { getUsage, lockUser } from '../quotas/quotas.service.ts'
import { parseCertificate } from './certificate.ts'
import { appsDomainOf } from '../servers/apps-domain.ts'
import { getServerId } from '../services/service.helpers.ts'
import { parseHostname } from './hostname.ts'
import { composeTargets, parseRoute } from './route.input.ts'
import { isConfigured } from '../services/service.input.ts'

export async function domainsRoutes(app: FastifyInstance) {
  // --- Domaines, volumes, sauvegardes
  app.post<ApiRequest>('/api/services/:id/domains', async (req) => {
    const service = await findOwned('services', req.params.id, req.user.id)
    const route = parseRoute(req.body ?? {}, service)
    // Une adresse mène toujours à un conteneur connu.
    if (service.kind === 'database') badRequest('Une base de données n’a pas d’adresse publique')
    if (!isConfigured(service.kind, service.config))
      throw new HttpError(409, 'Enregistrez d’abord la source : le domaine doit mener à un conteneur connu')
    if (service.kind === 'compose') {
      const targets = composeTargets(service)
      const front = targets.find((t) => t.name === service.config.webUnit) ?? targets.find((t) => t.port)
      const chosen = targets.find((t) => t.name === route.unit) ?? front
      if (!chosen) return badRequest('Choisissez le conteneur qui reçoit les visiteurs')
      route.unit = chosen.name
      if (!route.port && !chosen.port) badRequest('Indiquez le port du conteneur')
      if (!route.port && chosen.name !== front?.name) route.port = chosen.port
    }
    // « Générer » : une adresse fournie par la plateforme, sans rien saisir ni prouver.
    const generate = req.body?.generate === true
    const server = (await queryOne('SELECT name FROM servers WHERE id = $1', [await getServerId(service)]))!
    const suffix = appsDomainOf(server.name)
    const typed = String(req.body?.hostname ?? '').toLowerCase()
    // Une adresse proposée par le formulaire : le nom du service, huit signes et le domaine de la plateforme.
    const suggested =
      typed.startsWith(`${service.name}-`) &&
      typed.endsWith(`.${suffix}`) &&
      /^[a-z0-9]{8}$/.test(typed.slice(service.name.length + 1, -suffix.length - 1))
    const platform = generate || suggested
    const hostname = generate
      ? `${service.name}-${randomUUID().slice(0, 8)}.${suffix}`
      : suggested
        ? typed
        : parseHostname(req.body?.hostname)
    const domain = await transaction(async (db) => {
      const { user, limits } = await lockUser(req.user.id, db)
      // Un nom déjà détenu reçoit un chemin de plus sans nouvelle preuve ni quota.
      const owned = await queryOne(
        'SELECT token, verified, platform FROM domains WHERE user_id = $1 AND hostname = $2 ORDER BY verified DESC LIMIT 1',
        [user.id, hostname],
        db,
      )
      if (suggested && (await queryOne('SELECT 1 FROM domains WHERE hostname = $1 AND user_id <> $2', [hostname, user.id], db)))
        badRequest('Adresse déjà prise, générez-en une autre')
      if (!owned && !platform) {
        const base = config.appsDomain
        const own = new URL(config.publicUrl).hostname
        if (hostname === base || hostname.endsWith('.' + base) || hostname === own) badRequest('Domaine réservé à la plateforme')
        if ((await getUsage(user.id, db)).domains >= limits.domains)
          throw new HttpError(409, `Quota dépassé (domaines) : ${limits.domains} au maximum`)
      }
      if ((await queryOne('SELECT count(*)::int AS n FROM domains WHERE service_id = $1', [service.id], db))!.n >= 20)
        badRequest('20 adresses au plus par service')
      return (
        (await queryOne(
          `INSERT INTO domains(service_id, user_id, hostname, token, platform, verified, unit, port, path, internal_path, strip_path, https)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT DO NOTHING RETURNING *`,
          [
            service.id,
            user.id,
            hostname,
            owned?.token ?? (platform ? '' : 'nkserv-' + randomToken(24)),
            owned?.platform ?? platform,
            owned?.verified ?? platform,
            route.unit,
            route.port,
            route.path,
            route.internalPath,
            route.stripPath,
            route.https,
          ],
          db,
        )) ?? badRequest('Cette adresse et ce chemin existent déjà')
      )
    })
    await audit(req, 'domaine.ajouter', domain.id, { domaine: hostname })
    return { id: domain.id, record: domain.verified ? undefined : { name: `_nkserv.${hostname}`, value: domain.token } }
  })

  app.put<ApiRequest>('/api/domains/:id', async (req) => {
    const domain = await findOwned('domains', req.params.id, req.user.id)
    const service = await findOwned('services', domain.service_id, req.user.id)
    const route = parseRoute(req.body ?? {}, service, domain)
    const enabled = typeof req.body?.enabled === 'boolean' ? req.body.enabled : domain.enabled
    if (
      await queryOne('SELECT 1 FROM domains WHERE hostname = $1 AND path = $2 AND id <> $3 AND (verified OR user_id = $4)', [
        domain.hostname,
        route.path,
        domain.id,
        domain.user_id,
      ])
    )
      badRequest('Cette adresse et ce chemin existent déjà')
    await queryMany(
      'UPDATE domains SET unit = $2, port = $3, path = $4, internal_path = $5, strip_path = $6, https = $7, enabled = $8 WHERE id = $1',
      [domain.id, route.unit, route.port, route.path, route.internalPath, route.stripPath, route.https, enabled],
    )
    await audit(req, 'domaine.modifier', domain.id, { domaine: domain.hostname })
    return { ok: true }
  })

  app.post<ApiRequest>('/api/domains/:id/verify', async (req) => {
    const domain = await findOwned('domains', req.params.id, req.user.id)
    const txt = await resolveTxt(`_nkserv.${domain.hostname}`).catch(() => [] as string[][])
    if (!domain.verified && !txt.some((t) => safeEqual(t.join(''), domain.token)))
      throw new HttpError(409, 'Enregistrement TXT introuvable. La propagation DNS peut prendre du temps.')
    if (!domain.verified)
      await transaction(async (db) => {
        // La preuve la plus récente l'emporte sur un ancien propriétaire, et vaut pour tous les chemins.
        await db.query('UPDATE domains SET verified = false WHERE hostname = $1 AND user_id <> $2', [
          domain.hostname,
          domain.user_id,
        ])
        await db.query('UPDATE domains SET verified = true WHERE hostname = $1 AND user_id = $2', [
          domain.hostname,
          domain.user_id,
        ])
      })
    await audit(req, 'domaine.verifier', domain.id)
    return { ok: true }
  })

  app.put<ApiRequest>('/api/domains/:id/certificate', async (req) => {
    const domain = await findOwned('domains', req.params.id, req.user.id)
    if (domain.platform) badRequest('Domaine fourni par la plateforme')
    const { chain, key, expires } = parseCertificate(req.body?.certificate, req.body?.key, domain.hostname)
    await queryMany('UPDATE domains SET cert_pem = $2, key_enc = $3, cert_expires_at = $4 WHERE id = $1', [
      domain.id,
      chain,
      encrypt(key),
      expires,
    ])
    await audit(req, 'domaine.certificat.ajouter', domain.id)
    return { expiresAt: expires }
  })

  app.delete<ApiRequest>('/api/domains/:id/certificate', async (req) => {
    const domain = await findOwned('domains', req.params.id, req.user.id)
    await queryMany('UPDATE domains SET cert_pem = NULL, key_enc = NULL, cert_expires_at = NULL WHERE id = $1', [domain.id])
    await audit(req, 'domaine.certificat.retirer', domain.id)
    return { ok: true }
  })

  app.delete<ApiRequest>('/api/domains/:id', async (req) => {
    const domain = await findOwned('domains', req.params.id, req.user.id)
    await queryMany('DELETE FROM domains WHERE id = $1', [domain.id])
    await audit(req, 'domaine.supprimer', domain.id, { domaine: domain.hostname })
    return { ok: true }
  })
}
