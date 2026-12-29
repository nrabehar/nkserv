// Offres et serveur local de départ. Tout reste modifiable dans Administration.
import { sha256 } from '../src/platform/core/crypto.ts'
import { queryMany } from '../src/platform/core/database.ts'

export async function insertDefaults(agentToken: string) {
  const plans = {
    Essai: {
      cpu: 1,
      memoryMb: 1024,
      pids: 512,
      diskMb: 4096,
      services: 5,
      domains: 2,
      concurrentBuilds: 1,
      queuedDeployments: 5,
      buildCpu: 1,
      buildMemoryMb: 1024,
      buildTimeoutSec: 600,
      sourceMb: 100,
      imageMb: 1024,
      buildLogKb: 2048,
    },
    Pro: {
      cpu: 2,
      memoryMb: 3072,
      pids: 1024,
      diskMb: 20480,
      services: 20,
      domains: 20,
      concurrentBuilds: 2,
      queuedDeployments: 10,
      buildCpu: 2,
      buildMemoryMb: 2048,
      buildTimeoutSec: 900,
      sourceMb: 500,
      imageMb: 2048,
      buildLogKb: 10240,
    },
  }
  // Prix par mois en ariary : zéro pour l'offre gratuite.
  const prices: Record<string, number> = { Essai: 0, Pro: 60_000 }
  for (const [name, limits] of Object.entries(plans))
    await queryMany('INSERT INTO plans(name, limits, price) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [
      name,
      JSON.stringify(limits),
      prices[name],
    ])
  await queryMany(
    "INSERT INTO servers(name, token_hash) VALUES ('local', $1) ON CONFLICT (name) DO UPDATE SET token_hash = EXCLUDED.token_hash",
    [sha256(agentToken)],
  )
}
