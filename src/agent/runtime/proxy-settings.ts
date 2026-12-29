import { readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { agentConfig } from '../config.ts'
import { ensureProxy } from './proxy.ts'

const file = join(agentConfig.stateDir, 'proxy.json')

export function loadProxySettings(): void {
  try {
    agentConfig.proxy.acmeEmail = JSON.parse(readFileSync(file, 'utf8')).acmeEmail
  } catch {
    // Aucun réglage enregistré : celui de l'environnement reste.
  }
}

/** Le proxy n'est recréé que si le réglage change : la coupure est brève mais réelle. */
export async function configureProxy({ acmeEmail }: { acmeEmail: string }): Promise<void> {
  if (!/^[^\s@=]+@[^\s@=]+$/.test(acmeEmail) || acmeEmail === agentConfig.proxy.acmeEmail) return
  agentConfig.proxy.acmeEmail = acmeEmail
  await mkdir(agentConfig.stateDir, { recursive: true })
  await writeFile(file, JSON.stringify({ acmeEmail }))
  await ensureProxy(agentConfig.proxy)
}
