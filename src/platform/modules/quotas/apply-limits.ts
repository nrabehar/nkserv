import { queryMany, queryOne } from '../../core/database.ts'
import { askAgent, isServerOnline } from '../servers/agent-hub.ts'
import { mergeLimits } from './quotas.service.ts'

/** À chaque connexion d'un serveur : il a pu redémarrer, ou manquer un changement d'offre. */
export async function applyLimitsToServer(serverId: string) {
  const users = await queryMany(
    `SELECT u.*, p.limits FROM users u JOIN plans p ON p.id = u.plan_id
     WHERE EXISTS (SELECT 1 FROM projects x WHERE x.user_id = u.id AND x.server_id = $1)`,
    [serverId],
  )
  for (const user of users)
    await askAgent(serverId, 'applyLimits', { userId: user.id, limits: mergeLimits(user) }).catch((error) =>
      console.error('plafond', user.id, error.message),
    )
}

export async function applyLimitsToServers(userId: string) {
  const user = await queryOne('SELECT u.*, p.limits FROM users u JOIN plans p ON p.id = u.plan_id WHERE u.id = $1', [userId])
  for (const server of await queryMany('SELECT DISTINCT server_id FROM projects WHERE user_id = $1', [userId]))
    if (isServerOnline(server.server_id)) await askAgent(server.server_id, 'applyLimits', { userId, limits: mergeLimits(user!) })
}
