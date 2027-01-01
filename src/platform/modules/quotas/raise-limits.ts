import type { Limits } from '../../../shared/types.ts'

type Overrides = Partial<Record<keyof Limits, number>>

/**
 * Relève les limites d'un compte jusqu'à `wanted`, sans rien abaisser. Une valeur ajoutée par un relèvement précédent
 * s'efface quand l'offre suffit : sinon elle cacherait une offre agrandie depuis.
 */
export function raiseOverrides(plan: Limits, before: Overrides, current: Overrides, wanted: Overrides): Overrides {
  const overrides = { ...current }
  for (const [name, value] of Object.entries(wanted) as [keyof Limits, number][]) {
    const needed = Math.max(value, current[name] ?? 0)
    if (needed > plan[name] || before[name] !== undefined) overrides[name] = needed
    else delete overrides[name]
  }
  return overrides
}
