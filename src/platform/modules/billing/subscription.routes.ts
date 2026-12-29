import type { FastifyInstance } from 'fastify'
import { queryMany, queryOne } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { badRequest, parseInteger, parseString } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { offeredPlans, overflows } from './plans.service.ts'
import { receipt } from './receipt.ts'
import { createRequest, decideRequest, REQUEST_COLUMNS } from './requests.service.ts'
import { paymentMethods, savePaymentMethods } from './settings.service.ts'
import { GRACE_DAYS, subscriptionState } from './subscription.ts'

export async function subscriptionRoutes(app: FastifyInstance) {
  app.get('/api/subscription', async (req) => {
    const user = (await queryOne(
      'SELECT u.*, p.name AS plan_name, p.price::float AS price FROM users u JOIN plans p ON p.id = u.plan_id WHERE u.id = $1',
      [req.user.id],
    ))!
    const plans = await offeredPlans()
    return {
      planId: user.plan_id,
      plan: user.plan_name,
      price: user.price,
      paidUntil: user.paid_until,
      state: subscriptionState(user.paid_until),
      graceDays: GRACE_DAYS,
      plans: await Promise.all(plans.map(async (plan) => ({ ...plan, tooSmall: await overflows(user, plan.limits) }))),
      methods: await paymentMethods(),
      requests: await queryMany(
        `SELECT ${REQUEST_COLUMNS} FROM payment_requests r WHERE user_id = $1 ORDER BY created_at DESC LIMIT 24`,
        [req.user.id],
      ),
    }
  })

  app.post<ApiRequest>('/api/subscription/payments', async (req) => {
    await createRequest(req.user.id, {
      planId: parseString(req.body?.planId, 'Offre', 40),
      months: parseInteger(req.body?.months, 'Durée', 1, 12),
      method: parseString(req.body?.method, 'Moyen de paiement', 40),
      reference: parseString(req.body?.reference, 'Référence', 60),
    })
    await audit(req, 'abonnement.paiement.declarer')
    return { ok: true }
  })

  app.get<{ Params: { id: string } }>('/api/subscription/payments/:id/receipt', async (req, reply) => {
    const file = await receipt(req.user, req.params.id)
    reply.header('content-type', 'application/pdf')
    reply.header('content-disposition', 'attachment; filename="nkserv-recu.pdf"')
    return reply.send(file)
  })
}

export async function adminPaymentRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req) => {
    if (req.user.role !== 'admin' || req.via !== 'session') throw new HttpError(403, 'Réservé à l’administrateur')
  })

  app.get('/api/admin/payments', async () => ({
    methods: await paymentMethods(),
    requests: await queryMany(
      `SELECT ${REQUEST_COLUMNS}, u.email FROM payment_requests r JOIN users u ON u.id = r.user_id
       ORDER BY (r.status = 'pending') DESC, r.created_at DESC LIMIT 50`,
    ),
  }))

  app.put<ApiRequest>('/api/admin/payments', async (req) => {
    const list = Array.isArray(req.body?.methods) ? req.body.methods : badRequest('Moyens de paiement invalides')
    if (list.length > 10) badRequest('10 moyens de paiement au plus')
    const methods = list.map((entry: any) => ({
      name: parseString(entry?.name, 'Nom', 40),
      account: parseString(entry?.account, 'Numéro ou compte', 60),
      holder: parseString(entry?.holder, 'Titulaire', 80),
    }))
    if (new Set(methods.map((entry: { name: string }) => entry.name)).size !== methods.length)
      badRequest('Deux moyens de paiement portent le même nom')
    await savePaymentMethods(methods)
    await audit(req, 'admin.paiements.regler')
    return { ok: true }
  })

  app.post<ApiRequest>('/api/admin/payments/:id', async (req) => {
    const approve = req.body?.approve === true
    const reason = approve ? null : parseString(req.body?.reason, 'Motif', 200)
    await decideRequest(req.params.id, req.user.id, approve, reason)
    await audit(req, approve ? 'admin.paiement.valider' : 'admin.paiement.refuser', req.params.id)
    return { ok: true }
  })
}
