import { queryMany } from '../../core/database.ts'
import { overflows } from '../billing/plans.service.ts'
import { applyLimitsToServers } from './apply-limits.ts'

/**
 * Rend à des comptes les limites de leur offre. Un compte qui utilise déjà plus garde les siennes, sauf `force` :
 * son plafond de mémoire tomberait sous ce que ses applications occupent, et le noyau les arrêterait.
 */
export async function resetLimits(ids?: string[], force = false) {
  const users = await queryMany(
    `SELECT u.*, p.name AS plan_name, p.limits FROM users u JOIN plans p ON p.id = u.plan_id
     WHERE u.deleted_at IS NULL AND u.limit_overrides <> '{}' AND ($1::uuid[] IS NULL OR u.id = ANY($1))`,
    [ids ?? null],
  )
  const reset: string[] = []
  const kept: { id: string; email: string; plan: string; over: string[] }[] = []
  for (const user of users) {
    const over = force ? [] : await overflows({ ...user, limit_overrides: {} }, user.limits)
    if (over.length) {
      kept.push({ id: user.id, email: user.email, plan: user.plan_name, over })
      continue
    }
    await queryMany("UPDATE users SET limit_overrides = '{}' WHERE id = $1", [user.id])
    await applyLimitsToServers(user.id)
    reset.push(user.id)
  }
  return { reset, kept }
}
