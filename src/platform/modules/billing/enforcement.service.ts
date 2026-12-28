import { queryMany } from '../../core/database.ts'
import { notify } from '../notifications/notifications.service.ts'
import { getUsage, mergeLimits } from '../quotas/quotas.service.ts'

export const AUTOMATIC_REASONS = ['Solde épuisé', 'Plafond de dépense atteint', 'Trafic sortant du mois épuisé']

/** Alertes puis suspension ; reprise automatique quand la cause disparaît. */
export async function enforceBalances() {
  const month = new Date().toISOString().slice(0, 7)
  for (const user of await queryMany('SELECT u.*, p.limits, p.billed FROM users u JOIN plans p ON p.id = u.plan_id')) {
    const limits = mergeLimits(user)
    const use = await getUsage(user.id)
    const bal = Number(user.balance)
    const base = Number(user.balance_base)
    const cap = user.spend_cap === null ? null : Number(user.spend_cap)
    const why =
      user.billed && bal <= 0
        ? AUTOMATIC_REASONS[0]
        : user.billed && cap !== null && use.spent >= cap
          ? AUTOMATIC_REASONS[1]
          : use.egress_gb >= limits.egressGb
            ? AUTOMATIC_REASONS[2]
            : null
    for (const percent of [75, 90]) {
      if (user.billed && base > 0 && bal > 0 && bal <= base * (1 - percent / 100))
        await notify(user.id, `solde:${percent}:${base}`, `${percent} % de votre crédit est consommé.`)
      if (cap && use.spent >= (cap * percent) / 100)
        await notify(
          user.id,
          `plafond:${percent}:${month}:${cap}`,
          `${percent} % de votre plafond de dépense mensuel est atteint.`,
        )
      if (use.egress_gb >= (limits.egressGb * percent) / 100)
        await notify(user.id, `trafic:${percent}:${month}`, `${percent} % du trafic sortant du mois est consommé.`)
    }
    if (why && user.status === 'active') {
      await queryMany("UPDATE users SET status = 'suspended', suspend_reason = $2 WHERE id = $1", [user.id, why])
      await notify(user.id, `suspension:${Date.now()}`, `${why} : vos applications sont arrêtées. Vos données sont conservées.`)
    } else if (!why && user.status === 'suspended' && AUTOMATIC_REASONS.includes(user.suspend_reason))
      await queryMany("UPDATE users SET status = 'active', suspend_reason = NULL WHERE id = $1", [user.id])
  }
}
