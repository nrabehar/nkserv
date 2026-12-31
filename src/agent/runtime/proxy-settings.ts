import { readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { agentConfig } from '../config.ts'
import { applyEgressRules } from './egress.ts'
import { ensureProxy } from './proxy.ts'

const file = join(agentConfig.stateDir, 'proxy.json')

export function loadProxySettings(): void {
  try {
    const saved = JSON.parse(readFileSync(file, 'utf8'))
    agentConfig.proxy.acmeEmail = saved.acmeEmail ?? agentConfig.proxy.acmeEmail
    agentConfig.proxy.port = saved.port ?? agentConfig.proxy.port
  } catch {
    // Aucun réglage enregistré : celui de l'environnement reste.
  }
}

/** Le proxy n'est recréé que si le réglage change : la coupure est brève mais réelle. */
export async function configureProxy(wanted: { acmeEmail?: string; port?: number }): Promise<void> {
  const { proxy } = agentConfig
  const acmeEmail = wanted.acmeEmail && /^[^\s@=]+@[^\s@=]+$/.test(wanted.acmeEmail) ? wanted.acmeEmail : proxy.acmeEmail
  const port = wanted.port ?? proxy.port
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Port du proxy invalide')
  if (acmeEmail === proxy.acmeEmail && port === proxy.port) return
  Object.assign(proxy, { acmeEmail, port })
  await mkdir(agentConfig.stateDir, { recursive: true })
  await writeFile(file, JSON.stringify({ acmeEmail, port }))
  await ensureProxy(proxy)
  await applyEgressRules()
}
