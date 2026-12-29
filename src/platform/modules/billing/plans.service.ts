// Offres proposées et ce qui empêche d'en prendre une plus petite.
import { queryMany, queryOne, type Row } from '../../core/database.ts'
import type { Limits } from '../../../shared/types.ts'
import { getUsage, mergeLimits } from '../quotas/quotas.service.ts'

export const PLAN_COLUMNS = 'id, name, price::float, offered, limits'

export const offeredPlans = () => queryMany(`SELECT ${PLAN_COLUMNS} FROM plans WHERE offered ORDER BY price, name`)

/** Ce qu'il faudrait réduire avant de passer à ces limites. Une liste vide : l'offre convient. */
export async function overflows(user: Row, planLimits: Limits): Promise<string[]> {
  const limits = mergeLimits({ limits: planLimits, limit_overrides: user.limit_overrides })
  const use = await getUsage(user.id)
  const largest = (await queryOne('SELECT coalesce(max(cpu), 0)::float AS cpu FROM services WHERE user_id = $1', [user.id]))!
  const checks: [number, number, string][] = [
    [use.services, limits.services, 'services'],
    [use.memory_mb, limits.memoryMb, 'Mo de mémoire'],
    [use.disk_mb, limits.diskMb, 'Mo de disque'],
    [use.domains, limits.domains, 'domaines'],
    [largest.cpu, limits.cpu, 'cœurs sur un même service'],
  ]
  return checks.filter(([used, max]) => used > max).map(([used, max, what]) => `${used} ${what} pour ${max} au plus`)
}
