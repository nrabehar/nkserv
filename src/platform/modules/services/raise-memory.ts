// Un conteneur repris de Dokploy a pour limite ce qu'il y occupait, au repos. Trop juste, il est arrêté par le noyau.
import type { ContainerState } from '../../../shared/types.ts'
import { queryMany, type Row } from '../../core/database.ts'
import type { DeploymentPlan } from '../deployments/deployment.planner.ts'
import { notify } from '../notifications/notifications.service.ts'
import { getUsage, getUser, mergeLimits } from '../quotas/quotas.service.ts'
import { askAgent } from '../servers/agent-hub.ts'
import { storedUnits } from './compose.parser.ts'

const MOST_MB = 4096

/** Le double, dans ce que l'offre laisse libre. Rien s'il n'y a plus de place. */
export function nextMemory(current: number, roomMb: number): number | undefined {
  const next = Math.min(current * 2, MOST_MB, current + Math.floor(roomMb))
  return next > current ? next : undefined
}

/** La limite mesurée d'un conteneur, sauf si le fichier Compose en écrit une : celle-là est un choix. */
function measured(service: Row, units: { name: string; memoryMb: number; once?: boolean }[], name: string) {
  const known: number | undefined = service.config.unitMemoryMb?.[name]
  const unit = units.find((entry) => entry.name === name)
  return known && unit && !unit.once && unit.memoryMb === known ? known : undefined
}

/** Chaque manque de mémoire n'est traité qu'une fois, même après un redémarrage de la plateforme. */
export async function raiseMemory(serverId: string, service: Row, containers: ContainerState[]) {
  const mark = (container: ContainerState) => `${container.id.slice(0, 12)}:${container.restarts}`
  const short = containers.filter((c) => c.oomKilled && service.config.oomSeen?.[c.unit] !== mark(c))
  if (service.kind !== 'compose' || !service.config.unitMemoryMb || !short.length) return
  const { units } = storedUnits(service)
  for (const container of short) {
    const current = measured(service, units, container.unit)
    if (!current) continue
    const limits = mergeLimits(await getUser(service.user_id))
    const { memory_mb: used } = await getUsage(service.user_id)
    const next = nextMemory(current, limits.memoryMb - used)
    if (!next) {
      const full = current >= MOST_MB ? '' : ', et l’offre du compte n’en laisse plus'
      await notify(
        service.user_id,
        `memoire:${service.id}:${container.unit}:${current}`,
        `« ${container.unit} », dans « ${service.name} », manque de mémoire : ${current} Mo ne suffisent pas${full}.`,
      )
      continue
    }
    await askAgent(serverId, 'setMemory', {
      serviceId: service.id,
      deploymentId: container.deploymentId,
      unit: container.unit,
      memoryMb: next,
    })
    await queryMany(
      `UPDATE services SET memory_mb = memory_mb + $2, config = config || jsonb_build_object(
         'unitMemoryMb', (config->'unitMemoryMb') || $3::jsonb, 'oomSeen', coalesce(config->'oomSeen', '{}') || $4::jsonb)
       WHERE id = $1`,
      [
        service.id,
        next - current,
        JSON.stringify({ [container.unit]: next }),
        JSON.stringify({ [container.unit]: mark(container) }),
      ],
    )
    await notify(
      service.user_id,
      `memoire:${service.id}:${container.unit}:${next}`,
      `« ${container.unit} », dans « ${service.name} », manquait de mémoire : sa limite passe de ${current} à ${next} Mo.`,
    )
  }
}

/** Une version relancée telle quelle garde la mémoire ajoutée depuis. */
export function keepMemory(plan: DeploymentPlan, service: Row) {
  if (service.kind !== 'compose' || !service.config.unitMemoryMb) return
  const { units } = storedUnits(service)
  for (const unit of plan.units) unit.memoryMb = Math.max(unit.memoryMb, measured(service, units, unit.name) ?? 0)
}
