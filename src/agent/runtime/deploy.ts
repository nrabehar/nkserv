import { type DeploySpec, type Limits, containerName } from '../../shared/types.ts'
import { build } from '../build/builder.ts'
import { dockerApi, ignoreMissing } from '../docker/client.ts'
import { containerConfig, listContainers, removeContainer, writeFiles } from './containers.ts'
import { applyEgressRules, createProjectNetwork } from './egress.ts'
import { waitDependency, waitHealthy } from './health.ts'
import { pullLimited } from './images.ts'
import { tailLogs } from './logs.ts'
import { networkName } from './names.ts'
import { attachProxy } from './proxy.ts'
import { assertNotRestoring } from './restore-lock.ts'
import { retirable } from './retire.ts'
import { type DeployEvent, RunningDeployments } from './running-deployments.ts'
import { runToCompletion } from './tasks.ts'
import { appCaps } from './user-caps.ts'
import { ensureVolume } from './volumes.ts'

const running = new RunningDeployments<{ imageMb: number }>()

export const cancelDeploy = (id: string) => running.cancel(id)

export const deploy = (spec: DeploySpec, emit: (event: DeployEvent) => void) =>
  running.start(spec.deploymentId, emit, (signal, current) => run(spec, signal, current))

async function run(
  spec: DeploySpec,
  signal: AbortSignal,
  emit: (event: DeployEvent) => void,
): Promise<{ imageMb: number; webPort?: number }> {
  const log = (line: string) => emit({ log: line })
  const limits = spec.limits
  const created: string[] = []
  const stopped: string[] = []
  const extra = spec.units.reduce((a, u) => a + u.memoryMb, 0)
  try {
    let imageMb = 0
    const ids = new Map<string, string>()
    for (const source of spec.builds ?? []) {
      emit({ phase: 'building' })
      // Le plafond de taille vaut pour l'ensemble des images du déploiement.
      const remaining = { ...spec, limits: { ...limits, imageMb: Math.max(1, limits.imageMb - imageMb) } }
      imageMb += await build(remaining, source, log, signal, (phase) => emit({ phase }))
      ids.set(source.tag, source.tag)
    }
    emit({ phase: 'deploying' })
    for (const unit of spec.units)
      if (!ids.has(unit.image)) {
        // Image déjà construite par nkserv (retour arrière) : locale, jamais téléchargée.
        if (unit.image.startsWith('nkserv/')) {
          const image = await dockerApi('GET', `/images/${unit.image}/json`).catch(() => {
            throw new Error('Cette version n’est plus conservée')
          })
          ids.set(unit.image, image.Id)
          imageMb += Math.ceil(image.Size / 1048576)
          continue
        }
        const local = unit.curated ? await dockerApi('GET', `/images/${unit.image}/json`).catch(() => null) : null
        const image = local
          ? { id: local.Id as string, mb: Math.ceil(local.Size / 1048576) }
          : await pullLimited(unit.image, limits.imageMb, log, signal, spec.registries)
        ids.set(unit.image, image.id)
        imageMb += image.mb
      }
    signal.throwIfAborted()
    // Marge temporaire : l'ancienne et la nouvelle version coexistent pendant la bascule.
    const parent = await appCaps.apply(spec.userId, limits, extra)
    const network = networkName(spec.networkId)
    log('[nkserv] Préparation du réseau privé de l’environnement')
    await createProjectNetwork(network, spec.networkId)
    // Sous Linux, un pare-feu rechargé perd les règles : on les repose avant de démarrer du code.
    if (process.platform === 'linux') await applyEgressRules()
    await attachProxy(network)

    assertNotRestoring(spec.serviceId)
    if (spec.units.some((u) => u.volumes.length))
      for (const container of await listContainers(spec.serviceId, false)) {
        log('[nkserv] Arrêt de l’ancienne version (volume partagé)')
        await dockerApi('POST', `/containers/${container.Id}/stop?t=20`).catch(ignoreMissing)
        stopped.push(container.Id)
      }
    const first = spec.units[0]!
    if (spec.release) {
      log('[nkserv] Commande avant déploiement')
      const name = containerName(spec.deploymentId, 'release')
      await dockerApi('DELETE', `/containers/${name}?force=1&v=1`).catch(ignoreMissing)
      const config = containerConfig(first, ids.get(first.image)!, network, parent, {
        'nkserv.user': spec.userId,
        'nkserv.release': spec.deploymentId,
      })
      const { Id } = await dockerApi('POST', `/containers/create?name=${name}`, {
        ...config,
        Entrypoint: ['sh', '-c'],
        Cmd: [spec.release],
        HostConfig: { ...config.HostConfig, RestartPolicy: { Name: 'no' } },
        NetworkingConfig: undefined,
      })
      await writeFiles(Id, first.files)
      await runToCompletion(Id, log, signal)
    }
    for (const unit of spec.units) {
      const labels = {
        'nkserv.service': spec.serviceId,
        'nkserv.user': spec.userId,
        'nkserv.deployment': spec.deploymentId,
        'nkserv.unit': unit.name,
        'nkserv.memory': String(unit.memoryMb),
        ...(unit.once ? { 'nkserv.once': '1' } : {}),
      }
      for (const volume of unit.volumes)
        await ensureVolume(volume.id, volume.sizeMb, { 'nkserv.user': spec.userId, 'nkserv.service': spec.serviceId })
      const name = containerName(spec.deploymentId, unit.name)
      await dockerApi('DELETE', `/containers/${name}?force=1&v=1`).catch(ignoreMissing)
      const { Id } = await dockerApi(
        'POST',
        `/containers/create?name=${name}`,
        containerConfig(unit, ids.get(unit.image)!, network, parent, labels),
      )
      created.push(Id)
      await writeFiles(Id, unit.files)
      log(`[nkserv] Conteneur « ${unit.name} » créé`)
      for (const wanted of unit.waitFor ?? []) {
        const index = spec.units.findIndex((entry) => entry.name === wanted.unit)
        if (created[index]) await waitDependency(created[index], wanted, log, signal)
      }
      await dockerApi('POST', `/containers/${Id}/start`)
      log(`[nkserv] « ${unit.name} » démarré (${unit.cpu.toLocaleString('fr-FR')} cœur, ${unit.memoryMb} Mo)`)
    }
    // Le premier conteneur a pu faire recréer le groupe par systemd, sans plafond.
    await appCaps.reapply(spec.userId)
    return { imageMb, webPort: await waitHealthy(spec, created, log, signal) }
  } catch (error) {
    for (const id of created) {
      const container = await dockerApi('GET', `/containers/${id}/json`).catch(() => null)
      if (container?.State?.OOMKilled) log('[nkserv] Un conteneur a dépassé sa mémoire')
      await tailLogs(id, 40, log).catch(() => {})
      await dockerApi('DELETE', `/containers/${id}?force=1&v=1`).catch(() => {})
    }
    for (const id of stopped) await dockerApi('POST', `/containers/${id}/start`).catch(() => {})
    for (const source of spec.builds ?? []) await dockerApi('DELETE', `/images/${source.tag}`).catch(() => {})
    await appCaps.apply(spec.userId, limits, 0).catch(() => {})
    throw signal.aborted ? signal.reason : error
  }
}

/** Retire ce qu'a laissé un déploiement que la plateforme tient pour échoué ou annulé. */
export async function removeDeployment(params: { serviceId: string; deploymentId: string }) {
  running.cancel(params.deploymentId)
  for (const container of await listContainers(params.serviceId))
    if (container.Labels['nkserv.deployment'] === params.deploymentId) await removeContainer(container.Id)
}

/** Retire les anciennes versions, une fois le trafic basculé, puis rétablit le plafond normal. */
export async function finishDeploy(params: {
  serviceId: string
  userId: string
  keep: string
  limits: Limits
  dropImages: string[]
}) {
  for (const container of retirable(await listContainers(params.serviceId), params.keep)) await removeContainer(container.Id)
  await appCaps.apply(params.userId, params.limits, 0)
  for (const tag of params.dropImages) if (tag.startsWith('nkserv/')) await dockerApi('DELETE', `/images/${tag}`).catch(() => {})
}

export const applyLimits = (params: { userId: string; limits: Limits }) =>
  appCaps.apply(params.userId, params.limits).then(() => {})
