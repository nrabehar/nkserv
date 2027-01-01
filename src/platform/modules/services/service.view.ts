import type { ContainerState } from '../../../shared/types.ts'
import { type Row } from '../../core/database.ts'
import { isConfigured } from './service.input.ts'
import { containersByServer, isServerOnline, latestSamples } from '../servers/agent-hub.ts'

/** Entre deux chutes, il tourne quelques secondes : ce n'est pas « en marche ». */
export const isLooping = (container: Pick<ContainerState, 'restarts' | 'uptimeSec'>) =>
  container.restarts > 3 && (container.uptimeSec ?? Infinity) < 30

export function serviceView(service: Row, server?: string) {
  const { composeEnc: _composeEnc, ...publicConfig } = service.config
  const live = (containersByServer.get(server ?? '') ?? []).filter(
    (x) => x.serviceId === service.id && x.deploymentId === service.current_deployment,
  )
  const now = live.map((x) => latestSamples.get(x.id)).filter((x) => !!x)
  const state = service.busy
    ? 'déploiement'
    : !service.current_deployment
      ? 'jamais déployé'
      : service.desired === 'stopped'
        ? 'arrêté'
        : service.asleep
          ? 'en veille'
          : !isServerOnline(server ?? '')
            ? 'serveur injoignable'
            : live.length && live.every((x) => x.state === 'running' && !isLooping(x))
              ? 'en marche'
              : live.some((x) => x.state === 'restarting' || x.restarts > 0)
                ? 'redémarre en boucle'
                : live.length
                  ? 'arrêté'
                  : 'inconnu'
  return {
    id: service.id,
    projectId: service.project_id,
    environmentId: service.environment_id,
    name: service.name,
    kind: service.kind,
    config: publicConfig,
    configured: isConfigured(service.kind, service.config),
    cpu: Number(service.cpu),
    memoryMb: service.memory_mb,
    replicas: service.replicas,
    desired: service.desired,
    sleepAfterMinutes: service.sleep_after_minutes,
    autoDeploy: service.auto_deploy,
    backupEveryHours: service.backup_every_hours,
    backupKeep: service.backup_keep,
    previewsEnabled: service.previews_enabled,
    previewOf: service.preview_of,
    state,
    currentDeployment: service.current_deployment,
    units: live.map((x) => ({ unit: x.unit, state: x.state, restarts: x.restarts, oomKilled: x.oomKilled })),
    now: {
      cpu: now.reduce((a, x) => a + x.cpu, 0),
      memoryMb: now.reduce((a, x) => a + x.memoryBytes, 0) / 1048576,
      netIn: now.reduce((a, x) => a + x.netIn, 0),
      netOut: now.reduce((a, x) => a + x.netOut, 0),
      diskRead: now.reduce((a, x) => a + x.diskReadRate, 0),
      diskWrite: now.reduce((a, x) => a + x.diskWriteRate, 0),
    },
  }
}
