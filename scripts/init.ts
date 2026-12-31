// Première installation : offres, prix et serveur local. Le compte administrateur se crée dans le navigateur.
// Sans effet sur une installation qui a déjà un administrateur.
import { pool, queryOne } from '../src/platform/core/database.ts'
import { insertDefaults } from './defaults.ts'

const token = process.env.NKSERV_AGENT_TOKEN
if (!(await queryOne("SELECT 1 FROM users WHERE role = 'admin'"))) {
  if (!token) throw new Error('NKSERV_AGENT_TOKEN est nécessaire à la première installation')
  await insertDefaults(token)
  // Lu par install.sh : il reste un compte à créer.
  console.log('nouveau')
}
await pool.end()
