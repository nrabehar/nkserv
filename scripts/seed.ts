// Données de développement : offres, serveur local, un administrateur et un utilisateur de test.
import { appendFileSync, mkdirSync } from 'node:fs'
import { randomToken } from '../src/platform/core/crypto.ts'
import { pool, queryOne } from '../src/platform/core/database.ts'
import { hashPassword } from '../src/platform/modules/auth/password.ts'
import { insertDefaults } from './defaults.ts'

await insertDefaults(process.env.NKSERV_AGENT_TOKEN!)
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
    mkdirSync('data', { recursive: true })
    appendFileSync('data/comptes-dev.txt', `${email} ${pw}\n`, { mode: 0o600 })
    console.log(`${email} créé, mot de passe dans data/comptes-dev.txt`)
  }
}
await pool.end()
