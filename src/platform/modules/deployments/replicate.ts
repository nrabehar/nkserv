// Plusieurs instances identiques d'un service, derrière le même nom. Logique pure.
import { type DeploymentPlan } from './deployment.planner.ts'

export const replicaName = (name: string, index: number) => (index ? `${name}-${index + 1}` : name)

/** Ajuste le plan au nombre d'instances voulu, y compris pour le retour à une ancienne version. */
export function replicate(plan: DeploymentPlan, count: number): DeploymentPlan {
  const first = plan.units[0]!
  const name = first.alias ?? first.name
  return {
    ...plan,
    units: Array.from({ length: count }, (_, index) => ({ ...first, name: replicaName(name, index), alias: name })),
    web: plan.web ? { ...plan.web, replicas: count } : undefined,
  }
}
