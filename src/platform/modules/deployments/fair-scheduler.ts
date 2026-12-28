import { type Row } from '../../core/database.ts'
import { mergeLimits } from '../quotas/quotas.service.ts'

/** Ordre de passage : d'abord l'utilisateur qui a le moins de travaux en cours, puis celui servi il y a le plus longtemps. */
export function pickNext(queued: Row[], active: Row[], globalBuilds: number, online: (id: string) => boolean): Row | undefined {
  const builds = active.filter((a) => a.needs_build)
  const mine = (userId: string, building: boolean) =>
    active.filter((a) => a.user_id === userId && a.needs_build === building).length
  return queued
    .filter(
      (deployment) =>
        online(deployment.server_id) &&
        deployment.user_status === 'active' &&
        !active.some((a) => a.service_id === deployment.service_id) &&
        (deployment.needs_build
          ? builds.filter((b) => b.server_id === deployment.server_id).length < globalBuilds &&
            mine(deployment.user_id, true) < mergeLimits(deployment).concurrentBuilds
          : mine(deployment.user_id, false) < 3),
    )
    .sort(
      (left, right) =>
        active.filter((x) => x.user_id === left.user_id).length - active.filter((x) => x.user_id === right.user_id).length ||
        Number(left.last_start ?? 0) - Number(right.last_start ?? 0) ||
        +left.created_at - +right.created_at,
    )[0]
}
