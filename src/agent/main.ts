import { cleanupBuilds } from './build/cleanup.ts'
import { agentConfig } from './config.ts'
import { connect, sendSamples } from './connection.ts'
import { handle, input, stopAllStreams } from './handlers.ts'
import { initCgroups } from './runtime/cgroups.ts'
import { collectMetrics, setLastSample } from './runtime/metrics.ts'
import { ensureProxy } from './runtime/proxy.ts'

const info = await initCgroups()
await cleanupBuilds()
await ensureProxy(agentConfig.proxy)

const facts = {
  docker: info.ServerVersion,
  cpus: info.NCPU,
  memoryMb: Math.floor((info.MemTotal as number) / 1048576),
  storage: info.Driver,
  cgroupDriver: info.CgroupDriver,
  userns: JSON.stringify(info.SecurityOptions ?? []).includes('name=userns'),
  os: info.OperatingSystem,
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

setLastSample((samples) => sendSamples({ t: 'samples', samples, containers: [] }))
setInterval(measure, agentConfig.sampleMs)
connect(facts, { handle, input, opened: () => void measure(), closed: stopAllStreams })
console.log('Agent prêt', facts)
