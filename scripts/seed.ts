// Données de développement : offres, prix, serveur local, un administrateur et un utilisateur de test.
import { appendFileSync, mkdirSync } from 'node:fs'
import { randomToken, sha256 } from '../src/platform/core/crypto.ts'
import { pool, queryMany, queryOne } from '../src/platform/core/database.ts'
import { hashPassword } from '../src/platform/modules/auth/password.ts'
import { addCredit } from '../src/platform/modules/billing/ledger.service.ts'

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
    buildMinutes: 100,
    egressGb: 10,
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
    buildMinutes: 1000,
    egressGb: 200,
  },
}
for (const [n, l] of Object.entries(plans))
  await queryMany('INSERT INTO plans(name, limits, billed) VALUES ($1,$2,true) ON CONFLICT DO NOTHING', [n, JSON.stringify(l)])
if (!(await queryOne('SELECT 1 FROM prices')))
  for (const [m, p] of [
    ['cpu_hours', 0.0278],
    ['memory_gb_hours', 0.0139],
    ['disk_gb_hours', 0.00021],
    ['egress_gb', 0.05],
    ['build_minutes', 0.005],
  ] as const)
    await queryMany("INSERT INTO prices(metric, unit_price, valid_from) VALUES ($1,$2,'2026-01-01')", [m, p])
await queryMany(
  "INSERT INTO servers(name, token_hash) VALUES ('local', $1) ON CONFLICT (name) DO UPDATE SET token_hash = EXCLUDED.token_hash",
  [sha256(process.env.NKSERV_AGENT_TOKEN!)],
)
for (const [email, role, plan] of [
  ['admin@nkserv.test', 'admin', 'Pro'],
  ['demo@nkserv.test', 'user', 'Essai'],
] as const) {
  const pw = randomToken(12)
  const u = await queryOne(
    'INSERT INTO users(email, password_hash, role, plan_id) SELECT $1,$2,$3,id FROM plans WHERE name = $4 ON CONFLICT DO NOTHING RETURNING id',
    [email, await hashPassword(pw), role, plan],
  )
  if (u) {
    await addCredit(u.id, '20', `seed:${u.id}`, 'Crédit de démonstration')
    mkdirSync('data', { recursive: true })
    appendFileSync('data/comptes-dev.txt', `${email} ${pw}\n`, { mode: 0o600 })
    console.log(`${email} créé, mot de passe dans data/comptes-dev.txt`)
  }
}
await pool.end()
