// Le client envoie l'argent hors de la plateforme et le déclare ; l'administrateur vérifie puis valide.
// La nouvelle date de fin et le changement d'état partent dans la même transaction.
import { queryMany, queryOne, transaction } from '../../core/database.ts'
import { badRequest, UUID_TEXT } from '../../core/validation.ts'
import { notify } from '../notifications/notifications.service.ts'
import { applyLimitsToServers } from '../quotas/apply-limits.ts'
import { formatAriary } from './money.ts'
import { overflows, PLAN_COLUMNS } from './plans.service.ts'
import { paymentMethods } from './settings.service.ts'
import { enforceSubscriptions } from './subscription.service.ts'
import { DURATIONS, nextEnd } from './subscription.ts'

const MAX_PENDING = 3

export const REQUEST_COLUMNS = `r.id, r.method, r.amount::float, r.reference, r.status, r.reason, r.months,
  r.paid_until AS "paidUntil", r.created_at AS "createdAt", (SELECT name FROM plans WHERE id = r.plan_id) AS plan`

type Declaration = { planId: string; months: number; method: string; reference: string }

export async function createRequest(userId: string, { planId, months, method, reference }: Declaration) {
  if (!DURATIONS.includes(months)) badRequest('Durée inconnue')
  const plan = UUID_TEXT.test(planId)
    ? await queryOne(`SELECT ${PLAN_COLUMNS} FROM plans WHERE id = $1 AND offered AND price > 0`, [planId])
    : undefined
  if (!plan) badRequest('Offre inconnue')
  if (!(await paymentMethods()).some((entry) => entry.name === method)) badRequest('Moyen de paiement inconnu')
  const user = (await queryOne('SELECT * FROM users WHERE id = $1', [userId]))!
  const too = await overflows(user, plan!.limits)
  if (too.length) badRequest(`L’offre ${plan!.name} est trop petite : ${too.join(', ')}`)
  const { count } = (await queryOne(
    "SELECT count(*)::int AS count FROM payment_requests WHERE user_id = $1 AND status = 'pending'",
    [userId],
  ))!
  if (count >= MAX_PENDING) badRequest(`${MAX_PENDING} paiements attendent déjà une vérification`)
  const created = await queryOne(
    'INSERT INTO payment_requests(user_id, method, amount, reference, plan_id, months) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id',
    [userId, method, plan!.price * months, reference, plan!.id, months],
  )
  if (!created) badRequest('Cette référence a déjà été déclarée')
  for (const admin of await queryMany("SELECT id FROM users WHERE role = 'admin' AND status = 'active'"))
    await notify(admin.id, `paiement:${created!.id}`, `Un paiement ${method} attend votre vérification.`)
}

export async function decideRequest(id: string, adminId: string, approve: boolean, reason: string | null) {
  if (!UUID_TEXT.test(id)) badRequest('Paiement inconnu')
  const request = await transaction(async (db) => {
    const row = await queryOne(
      `UPDATE payment_requests SET status = $2, reason = $3, decided_at = now(), decided_by = $4
       WHERE id = $1 AND status = 'pending' RETURNING *`,
      [id, approve ? 'approved' : 'rejected', reason, adminId],
      db,
    )
    if (!row) badRequest('Ce paiement est déjà traité')
    if (!approve) return row!
    // Les paiements déclarés avant l'abonnement n'ont pas d'offre : ils ne peuvent qu'être refusés.
    if (!row!.plan_id) badRequest('Ce paiement date de l’ancienne facturation : refusez-le')
    const user = (await queryOne(
      'SELECT u.plan_id, u.paid_until, p.price::float FROM users u JOIN plans p ON p.id = u.plan_id WHERE u.id = $1 FOR UPDATE OF u',
      [row!.user_id],
      db,
    ))!
    const plan = (await queryOne('SELECT price::float FROM plans WHERE id = $1', [row!.plan_id], db))!
    const end = nextEnd({
      samePlan: user.plan_id === row!.plan_id,
      paidUntil: user.paid_until,
      oldPrice: user.price,
      newPrice: plan.price,
      months: row!.months,
    })
    await db.query(
      "UPDATE users SET limit_overrides = CASE WHEN plan_id = $2 THEN limit_overrides ELSE '{}' END, plan_id = $2, paid_until = $3 WHERE id = $1",
      [row!.user_id, row!.plan_id, end],
    )
    await db.query('UPDATE payment_requests SET paid_until = $2 WHERE id = $1', [id, end])
    return { ...row!, end }
  })
  const value = formatAriary(Number(request.amount))
  await notify(
    request.user_id,
    `paiement:${id}`,
    approve
      ? `Votre paiement de ${value} est validé. Abonnement jusqu’au ${request.end.toLocaleDateString('fr-FR')}.`
      : `Votre paiement de ${value} est refusé : ${reason}.`,
  )
  if (approve) {
    await enforceSubscriptions(request.user_id)
    await applyLimitsToServers(request.user_id)
  }
}
