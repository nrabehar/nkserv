import type { FastifyInstance, FastifyRequest } from 'fastify'
import { decrypt, encrypt, randomToken, sha256 } from '../../core/crypto.ts'
import { queryMany, queryOne } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { findOwned } from '../../core/ownership.ts'
import { badRequest, parseChoice, parseInteger, parseString, UUID_TEXT } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { throttle } from '../auth/login.service.ts'
import { hashPassword, verifyPassword } from '../auth/password.ts'
import { readSession } from '../auth/session.ts'
import { checkTotp, newTotpSecret } from '../auth/totp.ts'
import { subscriptionState } from '../billing/subscription.ts'
import { getUsage, mergeLimits } from '../quotas/quotas.service.ts'
import { containersByServer, latestSamples } from '../servers/agent-hub.ts'

export async function accountRoutes(app: FastifyInstance) {
  app.get('/api/me', async (req) => {
    const user = req.user
    const run = [...containersByServer.values()].flat()
    const mine = new Set((await queryMany('SELECT id FROM services WHERE user_id = $1', [user.id])).map((s) => s.id))
    const live = run
      .filter((c) => mine.has(c.serviceId))
      .map((c) => latestSamples.get(c.id))
      .filter((x) => !!x)
    return {
      id: user.id,
      email: user.email,
      role: user.role,
      plan: user.plan_name,
      paidUntil: user.paid_until,
      subscription: subscriptionState(user.paid_until),
      price: user.plan_price,
      status: user.status,
      suspendReason: user.suspend_reason,
      totp: user.totp_enabled,
      limits: mergeLimits(user),
      usage: await getUsage(user.id),
      now: { cpu: live.reduce((x, y) => x + y.cpu, 0), memoryMb: live.reduce((x, y) => x + y.memoryBytes, 0) / 1048576 },
      notifications: await queryMany(
        'SELECT id, message, read, at FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 20',
        [user.id],
      ),
    }
  })

  app.post('/api/notifications/read', async (req) => {
    await queryMany('UPDATE notifications SET read = true WHERE user_id = $1', [req.user.id])
    return { ok: true }
  })

  // --- Compte : réservé à une session, jamais à un jeton
  const session = async (req: FastifyRequest) => {
    if (req.via !== 'session') throw new HttpError(403, 'Action réservée à l’interface web')
  }

  const confirm = async (req: FastifyRequest<ApiRequest>) => {
    // Une session volée ne permet pas d'essayer des mots de passe sans fin.
    throttle(`confirmation:${req.user.id}`, 10)
    if (!(await verifyPassword(String(req.body?.password ?? ''), req.user.password_hash)))
      throw new HttpError(403, 'Mot de passe incorrect')
  }

  app.post<ApiRequest>('/api/account/password', { preHandler: session }, async (req) => {
    await confirm(req)
    const password = String(req.body?.next ?? '')
    if (password.length < 12 || password.length > 200) badRequest('Nouveau mot de passe : 12 caractères au moins')
    await queryMany('UPDATE users SET password_hash = $2 WHERE id = $1', [req.user.id, await hashPassword(password)])
    await queryMany('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [req.user.id, sha256(readSession(req)!)])
    await audit(req, 'compte.motdepasse')
    return { ok: true }
  })

  app.post<ApiRequest>('/api/account/totp', { preHandler: session }, async (req) => {
    if (req.user.totp_enabled) badRequest('Double authentification déjà active')
    const secret = newTotpSecret()
    await queryMany('UPDATE users SET totp_secret_enc = $2 WHERE id = $1', [req.user.id, encrypt(secret)])
    return { secret: secret, uri: `otpauth://totp/nkserv:${encodeURIComponent(req.user.email)}?secret=${secret}&issuer=nkserv` }
  })

  app.post<ApiRequest>('/api/account/totp/enable', { preHandler: session }, async (req) => {
    const step =
      req.user.totp_secret_enc && !req.user.totp_enabled
        ? checkTotp(decrypt(req.user.totp_secret_enc), String(req.body?.code ?? ''), 0)
        : null
    if (step === null) badRequest('Code incorrect')
    await queryMany('UPDATE users SET totp_enabled = true, totp_last_step = $2 WHERE id = $1', [req.user.id, step])
    await audit(req, 'compte.2fa.activer')
    return { ok: true }
  })

  app.post<ApiRequest>('/api/account/totp/disable', { preHandler: session }, async (req) => {
    await confirm(req)
    await queryMany('UPDATE users SET totp_enabled = false, totp_secret_enc = NULL WHERE id = $1', [req.user.id])
    await audit(req, 'compte.2fa.desactiver')
    return { ok: true }
  })

  app.get('/api/sessions', { preHandler: session }, async (req) =>
    queryMany(
      `SELECT id, ip, user_agent AS "userAgent", created_at AS "createdAt", last_seen AS "lastSeen", token_hash = $2 AS current
       FROM sessions WHERE user_id = $1 AND expires_at > now() AND last_seen > now() - interval '24 hours' ORDER BY last_seen DESC`,
      [req.user.id, sha256(readSession(req)!)],
    ),
  )

  app.delete('/api/sessions', { preHandler: session }, async (req) => {
    await queryMany('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [req.user.id, sha256(readSession(req)!)])
    await audit(req, 'compte.session.fermer')
    return { ok: true }
  })

  app.delete<ApiRequest>('/api/sessions/:id', { preHandler: session }, async (req) => {
    if (!UUID_TEXT.test(req.params.id)) badRequest('Session inconnue')
    await queryMany('DELETE FROM sessions WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id])
    await audit(req, 'compte.session.fermer')
    return { ok: true }
  })

  app.get('/api/tokens', async (req) =>
    queryMany(
      'SELECT id, name, scope, expires_at AS "expiresAt", last_used AS "lastUsed" FROM api_tokens WHERE user_id = $1 ORDER BY created_at',
      [req.user.id],
    ),
  )

  app.post<ApiRequest>('/api/tokens', { preHandler: session }, async (req) => {
    const token = 'nks_' + randomToken()
    const created = await queryOne(
      'INSERT INTO api_tokens(user_id, name, token_hash, scope, expires_at) VALUES ($1,$2,$3,$4, now() + make_interval(days => $5)) RETURNING id',
      [
        req.user.id,
        parseString(req.body?.name, 'Nom', 60),
        sha256(token),
        parseChoice(req.body?.scope, 'Droits', ['read', 'write']),
        parseInteger(req.body?.days ?? 90, 'Durée (jours)', 1, 365),
      ],
    )
    await audit(req, 'jeton.creer', created!.id)
    return { id: created!.id, token: token }
  })

  app.delete<ApiRequest>('/api/tokens/:id', { preHandler: session }, async (req) => {
    const token = await findOwned('api_tokens', req.params.id, req.user.id)
    await queryMany('DELETE FROM api_tokens WHERE id = $1', [token.id])
    await audit(req, 'jeton.supprimer', token.id)
    return { ok: true }
  })

  app.get('/api/audit', async (req) =>
    queryMany('SELECT id, action, target, ip, at FROM audit_log WHERE user_id = $1 ORDER BY id DESC LIMIT 100', [req.user.id]),
  )
}
