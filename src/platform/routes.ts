import type { FastifyInstance } from 'fastify'
import { queryMany } from './core/database.ts'
import { accountRoutes } from './modules/account/account.routes.ts'
import { adminRoutes } from './modules/admin/admin.routes.ts'
import { authRoutes, loginRoutes } from './modules/auth/auth.routes.ts'
import { authenticate } from './modules/auth/authenticate.ts'
import { billingRoutes } from './modules/billing/billing.routes.ts'
import { backupsRoutes } from './modules/databases/backups.routes.ts'
import { deploymentsRoutes } from './modules/deployments/deployments.routes.ts'
import { domainsRoutes } from './modules/domains/domains.routes.ts'
import { proxyRoutes } from './modules/domains/proxy.routes.ts'
import { webhookRoutes } from './modules/git/webhook.routes.ts'
import { projectsRoutes } from './modules/projects/projects.routes.ts'
import { acceptAgent } from './modules/servers/agent-hub.ts'
import { servicesRoutes } from './modules/services/services.routes.ts'
import { handleTerminal } from './modules/terminal/terminal.gateway.ts'
import { terminalRoutes } from './modules/terminal/terminal.routes.ts'

/** Routes sans session : chacune possède son propre contrôle (mot de passe, signature ou jeton). */
const publicModules = [loginRoutes, webhookRoutes, proxyRoutes]

/** Routes protégées : `authenticate` s'exécute avant chacune d'elles. */
const privateModules = [
  authRoutes,
  accountRoutes,
  projectsRoutes,
  servicesRoutes,
  deploymentsRoutes,
  terminalRoutes,
  domainsRoutes,
  backupsRoutes,
  billingRoutes,
  adminRoutes,
]

export async function registerRoutes(app: FastifyInstance) {
  app.get('/health', async () => {
    await queryMany('SELECT 1')
    return { ok: true }
  })
  app.get('/agent', { websocket: true }, (socket) => acceptAgent(socket))
  app.get('/terminal', { websocket: true }, (socket, req) => void handleTerminal(socket, req))

  for (const routes of publicModules) await app.register(routes)
  await app.register(async (scope) => {
    scope.addHook('preHandler', authenticate)
    for (const routes of privateModules) await scope.register(routes)
  })
}
