import { queryMany, queryOne } from '../../core/database.ts'
import { askAgent, isServerOnline } from '../servers/agent-hub.ts'
import { mergeLimits } from './quotas.service.ts'

export async function applyLimitsToServers(userId: string) {
  const user = await queryOne('SELECT u.*, p.limits FROM users u JOIN plans p ON p.id = u.plan_id WHERE u.id = $1', [userId])
  for (const server of await queryMany('SELECT DISTINCT server_id FROM projects WHERE user_id = $1', [userId]))
    if (isServerOnline(server.server_id)) await askAgent(server.server_id, 'applyLimits', { userId, limits: mergeLimits(user!) })
}
