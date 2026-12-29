import type { FastifyInstance } from 'fastify'
import { decrypt, encrypt } from '../../core/crypto.ts'
import { queryOne } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { assertPublicUrl } from '../../core/outbound.ts'
import { badRequest } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { deliver, emailAvailable } from './delivery.ts'

export async function alertsRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req) => {
    if (req.method !== 'GET' && req.via !== 'session') throw new HttpError(403, 'Action réservée à l’interface web')
  })

  // L'adresse du webhook contient souvent un secret : seul son serveur est réaffiché.
  app.get('/api/alerts', async (req) => {
    const user = (await queryOne('SELECT alert_email, alert_webhook_enc FROM users WHERE id = $1', [req.user.id]))!
    return {
      emailAvailable,
      email: user.alert_email,
      webhookHost: user.alert_webhook_enc ? new URL(decrypt(user.alert_webhook_enc)).host : null,
    }
  })

  // Un champ absent reste inchangé ; un webhook vide est retiré.
  app.put<ApiRequest>('/api/alerts', async (req) => {
    const { email, webhook } = req.body ?? {}
    if (typeof email === 'boolean') await queryOne('UPDATE users SET alert_email = $2 WHERE id = $1', [req.user.id, email])
    if (webhook !== undefined)
      await queryOne('UPDATE users SET alert_webhook_enc = $2 WHERE id = $1', [
        req.user.id,
        webhook ? encrypt(await assertPublicUrl(webhook, 'Webhook')) : null,
      ])
    await audit(req, 'compte.alertes')
    return { ok: true }
  })

  app.post('/api/alerts/test', async (req) => {
    const failures = await deliver(req.user.id, 'Message d’essai : les alertes fonctionnent.')
    if (failures.length) badRequest(failures.join(', '))
    return { ok: true }
  })
}
