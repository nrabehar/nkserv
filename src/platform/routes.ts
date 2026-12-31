import type { FastifyInstance } from 'fastify'
import { queryMany } from './core/database.ts'
import { accountRoutes } from './modules/account/account.routes.ts'
import { adminRoutes } from './modules/admin/admin.routes.ts'
import { authRoutes, loginRoutes } from './modules/auth/auth.routes.ts'
import { setupRoutes } from './modules/auth/setup.routes.ts'
import { addressRoutes } from './modules/settings/address.routes.ts'
import { authenticate } from './modules/auth/authenticate.ts'
import { adminPaymentRoutes, subscriptionRoutes } from './modules/billing/subscription.routes.ts'
import { environmentsRoutes } from './modules/environments/environments.routes.ts'
import { importRoutes } from './modules/databases/import.routes.ts'
import { recoveryRoutes } from './modules/auth/recovery.routes.ts'
import { consoleRoutes, serverMaintenanceRoutes } from './modules/console/console.routes.ts'
import { activityRoutes } from './modules/activity/activity.routes.ts'
import { backupsRoutes } from './modules/databases/backups.routes.ts'
import { deploymentsRoutes } from './modules/deployments/deployments.routes.ts'
import { dokployRoutes } from './modules/dokploy/dokploy.routes.ts'
import { domainsRoutes } from './modules/domains/domains.routes.ts'
import { proxyRoutes } from './modules/domains/proxy.routes.ts'
import { metricsRoutes } from './modules/metrics/metrics.routes.ts'
import { alertsRoutes } from './modules/notifications/alerts.routes.ts'
import { githubAppRoutes, githubReturnRoutes } from './modules/git/github-app.routes.ts'
import { gitRoutes } from './modules/git/git.routes.ts'
import { updateRoutes } from './modules/updates/updates.routes.ts'
import { webhookRoutes } from './modules/git/webhook.routes.ts'
import { membersRoutes } from './modules/projects/members.routes.ts'
import { projectEnvRoutes } from './modules/projects/project-env.routes.ts'
import { githubLoginRoutes } from './modules/auth/github.routes.ts'
import { registriesRoutes } from './modules/account/registries.routes.ts'
import { sleepRoutes } from './modules/services/sleep.routes.ts'
import { filesRoutes } from './modules/services/files.routes.ts'
import { linkRoutes } from './modules/services/link.routes.ts'
import { composeRoutes } from './modules/services/compose.routes.ts'
import { copyRoutes } from './modules/services/copy.routes.ts'
import { trafficRoutes } from './modules/domains/traffic.routes.ts'
import { projectsRoutes } from './modules/projects/projects.routes.ts'
import { acceptAgent } from './modules/servers/agent-hub.ts'
import { servicesRoutes } from './modules/services/services.routes.ts'
import { handleTerminal } from './modules/terminal/terminal.gateway.ts'
import { tasksRoutes } from './modules/tasks/tasks.routes.ts'
import { terminalRoutes } from './modules/terminal/terminal.routes.ts'

/** Routes sans session : chacune possède son propre contrôle (mot de passe, signature ou jeton). */
const publicModules = [
  setupRoutes,
  recoveryRoutes,
  githubLoginRoutes,
  loginRoutes,
  webhookRoutes,
  proxyRoutes,
  githubReturnRoutes,
]

/** Routes protégées : `authenticate` s'exécute avant chacune d'elles. */
const privateModules = [
  activityRoutes,
  consoleRoutes,
  serverMaintenanceRoutes,
  authRoutes,
  accountRoutes,
  projectsRoutes,
  membersRoutes,
  registriesRoutes,
  copyRoutes,
  filesRoutes,
  composeRoutes,
  linkRoutes,
  sleepRoutes,
  trafficRoutes,
  projectEnvRoutes,
  servicesRoutes,
  deploymentsRoutes,
  terminalRoutes,
  domainsRoutes,
  gitRoutes,
  githubAppRoutes,
  backupsRoutes,
  importRoutes,
  subscriptionRoutes,
  environmentsRoutes,
  adminPaymentRoutes,
  adminRoutes,
  updateRoutes,
  dokployRoutes,
  addressRoutes,
  alertsRoutes,
  metricsRoutes,
  tasksRoutes,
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
