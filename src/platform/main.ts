import { buildApp } from './app.ts'
import { config } from './core/config.ts'
import { pool } from './core/database.ts'
import { startJobs } from './jobs.ts'
import { stopQueue, wakeQueue } from './modules/deployments/deployment.queue.ts'
import { recoverBackups } from './modules/databases/backups.service.ts'
import { recoverDeployments } from './modules/deployments/deployment.service.ts'
import { loadDokploy } from './modules/dokploy/dokploy.service.ts'
import { loadAddress } from './modules/settings/address.service.ts'

await loadAddress()
await loadDokploy()
const app = await buildApp()
await recoverDeployments()
await recoverBackups()
const stopJobs = startJobs()
await app.listen({ host: config.host, port: config.port })
wakeQueue()
console.log(`nkserv : ${config.publicUrl}`)

let closing = false
async function shutdown() {
  if (closing) return
  closing = true
  setTimeout(() => process.exit(0), 3000).unref()
  stopQueue()
  stopJobs()
  await app.close().catch(() => {})
  await pool.end()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
