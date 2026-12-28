import type { FastifyInstance } from 'fastify'
import { randomToken, sha256 } from '../../core/crypto.ts'
import { queryMany, queryOne } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { badRequest, parseChoice, parseNumber, parseSlug, parseString } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { hashPassword } from '../auth/password.ts'
import { addCredit } from '../billing/ledger.service.ts'
import { METRICS } from '../billing/metrics.ts'
import { currentPrices } from '../billing/prices.ts'
import { applyLimitsToServers } from '../quotas/apply-limits.ts'
import { getUsage, LIMIT_KEYS, mergeLimits } from '../quotas/quotas.service.ts'
import { isServerOnline } from '../servers/agent-hub.ts'
import { serverWarnings } from '../servers/server-warnings.ts'

export async function adminRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req) => {
    if (req.user.role !== 'admin' || req.via !== 'session') throw new HttpError(403, 'Réservé à l’administrateur')
  })

  app.get('/api/admin', async () => ({
    users: await Promise.all(
      (
        await queryMany(
          'SELECT u.*, p.name AS plan_name, p.limits FROM users u JOIN plans p ON p.id = u.plan_id ORDER BY u.created_at',
        )
      ).map(async (user) => ({
        id: user.id,
        email: user.email,
        role: user.role,
        planId: user.plan_id,
        plan: user.plan_name,
        status: user.status,
        suspendReason: user.suspend_reason,
        balance: Number(user.balance),
        overrides: user.limit_overrides,
        limits: mergeLimits(user),
        usage: await getUsage(user.id),
      })),
    ),
    plans: await queryMany('SELECT * FROM plans ORDER BY name'),
    servers: (
      await queryMany(
        "SELECT s.*, (SELECT coalesce(sum(x.memory_mb),0) FROM services x JOIN projects p ON p.id = x.project_id WHERE p.server_id = s.id AND x.desired = 'running')::int AS reserved FROM servers s ORDER BY name",
      )
    ).map((server) => ({
      id: server.id,
      name: server.name,
      online: isServerOnline(server.id),
      info: server.info,
      lastSeen: server.last_seen,
      reservedMb: server.reserved,
      warnings: serverWarnings(server.info),
    })),
    prices: await currentPrices(),
    audit: await queryMany(
      'SELECT a.id, u.email, a.action, a.target, a.ip, a.at FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 100',
    ),
  }))

  const limitsOf = (input: any, full: boolean) => {
    const out: Record<string, number> = {}
    for (const name of Object.keys(input ?? {})) if (!LIMIT_KEYS.includes(name as any)) badRequest(`Limite inconnue : ${name}`)
    for (const name of LIMIT_KEYS)
      if (input?.[name] !== undefined) out[name] = parseNumber(input[name], name, 0, 1e9)
      else if (full) badRequest(`Limite manquante : ${name}`)
    return out
  }

  app.post<ApiRequest>('/api/admin/users', async (req) => {
    const email = parseString(req.body?.email, 'Adresse').toLowerCase()
    const password = String(req.body?.password ?? '')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) badRequest('Adresse invalide')
    if (password.length < 12) badRequest('Mot de passe : 12 caractères au moins')
    const user = await queryOne(
      'INSERT INTO users(email, password_hash, plan_id) SELECT $1,$2,id FROM plans WHERE id = $3 ON CONFLICT DO NOTHING RETURNING id',
      [email, await hashPassword(password), parseString(req.body?.planId, 'Offre')],
    )
    if (!user) badRequest('Adresse déjà utilisée ou offre inconnue')
    await audit(req, 'admin.utilisateur.creer', user!.id)
    return user
  })

  app.patch<ApiRequest>('/api/admin/users/:id', async (req) => {
    const body = req.body ?? {}
    const user = (await queryOne('SELECT * FROM users WHERE id = $1', [req.params.id])) ?? badRequest('Utilisateur introuvable')
    if (body.planId) await queryMany('UPDATE users SET plan_id = $2 WHERE id = $1', [user.id, body.planId])
    if (body.overrides)
      await queryMany('UPDATE users SET limit_overrides = $2 WHERE id = $1', [
        user.id,
        JSON.stringify(limitsOf(body.overrides, false)),
      ])
    if (body.status) {
      if (user.id === req.user.id) badRequest('Impossible de suspendre son propre compte')
      const status = parseChoice(body.status, 'État', ['active', 'suspended'])
      await queryMany('UPDATE users SET status = $2, suspend_reason = $3 WHERE id = $1', [
        user.id,
        status,
        status === 'suspended' ? 'Suspendu par l’administrateur' : null,
      ])
    }
    await audit(req, 'admin.utilisateur.modifier', user.id, body)
    await applyLimitsToServers(user.id)
    return { ok: true }
  })

  app.post<ApiRequest>('/api/admin/users/:id/credit', async (req) => {
    const amount = parseNumber(req.body?.amount, 'Montant', -1e6, 1e6)
    const ref = 'manuel:' + parseString(req.body?.ref, 'Référence', 100)
    const done = await addCredit(
      req.params.id,
      amount.toFixed(8),
      ref,
      parseString(req.body?.note ?? 'Crédit manuel', 'Note'),
      amount >= 0 ? 'credit' : 'adjustment',
    )
    await audit(req, 'admin.credit', req.params.id, { amount, ref, applique: done })
    return { applied: done }
  })

  app.put<ApiRequest>('/api/admin/plans/:id', async (req) => {
    const limits = limitsOf(req.body?.limits, true)
    await queryMany('UPDATE plans SET limits = $2, billed = $3 WHERE id = $1', [
      req.params.id,
      JSON.stringify(limits),
      !!req.body?.billed,
    ])
    await audit(req, 'admin.offre.modifier', req.params.id)
    for (const user of await queryMany('SELECT id FROM users WHERE plan_id = $1', [req.params.id]))
      await applyLimitsToServers(user.id)
    return { ok: true }
  })

  app.post<ApiRequest>(
    '/api/admin/plans',
    async (req) =>
      (await queryOne('INSERT INTO plans(name, limits, billed) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id', [
        parseString(req.body?.name, 'Nom', 60),
        JSON.stringify(limitsOf(req.body?.limits, true)),
        !!req.body?.billed,
      ])) ?? badRequest('Nom déjà utilisé'),
  )

  app.post<ApiRequest>('/api/admin/prices', async (req) => {
    const metric = parseChoice(req.body?.metric, 'Mesure', Object.keys(METRICS))
    await queryMany('INSERT INTO prices(metric, unit_price) VALUES ($1,$2)', [
      metric,
      parseNumber(req.body?.unitPrice, 'Prix', 0, 1e6),
    ])
    await audit(req, 'admin.prix', metric, req.body)
    return { ok: true }
  })

  app.post<ApiRequest>('/api/admin/servers', async (req) => {
    const token = randomToken()
    const server =
      (await queryOne('INSERT INTO servers(name, token_hash) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING id', [
        parseSlug(req.body?.name, 'Nom'),
        sha256(token),
      ])) ?? badRequest('Nom déjà utilisé')
    await audit(req, 'admin.serveur.creer', server.id)
    return { id: server.id, token: token }
  })
}
