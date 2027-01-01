import { cleanupBuilds } from './build/cleanup.ts'
import { agentConfig } from './config.ts'
import { connect, sendSamples } from './connection.ts'
import { ensureImage } from './docker/ensure-image.ts'
import { handle, input, stopAllStreams } from './handlers.ts'
import { initCgroups } from './runtime/cgroups.ts'
import { applyEgressRules, createBuildNetwork, egressFiltered } from './runtime/egress.ts'
import { collectMetrics, setLastSample } from './runtime/metrics.ts'
import { watchOom } from './runtime/oom-watch.ts'
import { ensureProxy } from './runtime/proxy.ts'
import { appCaps } from './runtime/user-caps.ts'
import { loadProxySettings } from './runtime/proxy-settings.ts'

const info = await initCgroups()
loadProxySettings()
// En premier : après un redémarrage du serveur, Docker a déjà relancé les applications.
await applyEgressRules()
await appCaps.restore()
await cleanupBuilds()
await ensureProxy(agentConfig.proxy)
await createBuildNetwork()
// Sans attendre : la première construction n'aura pas à la télécharger.
void ensureImage(agentConfig.builderImage).catch((error) => console.error(error.message))

const facts = {
  docker: info.ServerVersion,
  cpus: info.NCPU,
  memoryMb: Math.floor((info.MemTotal as number) / 1048576),
  storage: info.Driver,
  cgroupDriver: info.CgroupDriver,
  userns: JSON.stringify(info.SecurityOptions ?? []).includes('name=userns'),
  os: info.OperatingSystem,
  egress: egressFiltered(),
}

let measuring = false
async function measure() {
  if (measuring) return
  measuring = true
  try {
    sendSamples({ t: 'samples', ...(await collectMetrics()) })
  } catch (error) {
    console.error('mesure :', (error as Error).message)
  } finally {
    measuring = false
  }
}

void watchOom()
setLastSample((samples) => sendSamples({ t: 'samples', samples, containers: [] }))
setInterval(measure, agentConfig.sampleMs)
connect(facts, { handle, input, opened: () => void measure(), closed: stopAllStreams })
console.log('Agent prêt', facts)
