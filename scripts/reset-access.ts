// Secours, à lancer sur le serveur : l'administrateur a perdu son mot de passe ou son téléphone.
//   npm run reset-access -- adresse@exemple.org
import { randomToken } from '../src/platform/core/crypto.ts'
import { pool, queryOne } from '../src/platform/core/database.ts'
import { resetAccess } from '../src/platform/modules/auth/access.service.ts'

const email = process.argv[2]?.trim().toLowerCase()
const user = email ? await queryOne('SELECT id FROM users WHERE email = $1', [email]) : undefined
if (!user) {
  console.error(email ? `Aucun compte ${email}` : 'Usage : npm run reset-access -- adresse@exemple.org')
  process.exitCode = 1
} else {
  const password = randomToken(18)
  await resetAccess(user.id, { password, disableTotp: true })
  console.log(`Nouveau mot de passe de ${email} : ${password}`)
  console.log('Double authentification retirée, sessions et jetons fermés. Changez ce mot de passe après connexion.')
}
await pool.end()
