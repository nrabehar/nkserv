import { composeTargets } from '../domains/route.input.ts'
import { DATABASE_KEYS, databasePassword } from '../databases/engines.ts'
import { SITE_USER } from '../domains/proxy-config.ts'
import type { FastifyInstance } from 'fastify'
import { config } from '../../core/config.ts'
import { decrypt, encrypt, randomToken } from '../../core/crypto.ts'
import { queryMany, queryOne, type Row, transaction } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest, openEventStream } from '../../core/http.ts'
import { findOwned, findShared } from '../../core/ownership.ts'
import { badRequest, parseChoice, parseSlug, parseString, parseInteger } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { databaseEnv, databaseUrl } from '../databases/engines.ts'
import { deployService } from '../deployments/deploy-service.ts'
import { environmentOf } from '../environments/environments.service.ts'
import { deploymentView } from '../deployments/deployment.view.ts'
import { appUrl } from '../domains/app-url.ts'
import { assertPublicGitUrl } from '../git/git-url.ts'
import { assertAccountActive, assertServiceFits, lockUser } from '../quotas/quotas.service.ts'
import { askAgent, callAgent } from '../servers/agent-hub.ts'
import { assertNoActiveDeployment, encryptJson, getServerId } from './service.helpers.ts'
import { ownConnection, tokenFor } from '../git/connections.service.ts'
import { githubApp } from '../git/github-app.service.ts'
import { createWebhook, repositoryPath } from '../git/forge.ts'
import { destroyService } from './service.removal.ts'
import { addVolume, isConfigured, parseServiceInput } from './service.input.ts'
import { parseEnv } from './service.validation.ts'
import { measuredUsage } from '../metrics/live.ts'
import { advise } from './resource-advice.ts'
import { serviceView } from './service.view.ts'
import { addPlatformAddress } from '../domains/platform-address.ts'
import { appsDomainOf } from '../servers/apps-domain.ts'

export async function servicesRoutes(app: FastifyInstance) {
  app.post<ApiRequest>('/api/projects/:id/services', async (req) => {
    const project = await findOwned('projects', req.params.id, req.user.id)
    const body = req.body ?? {}
    const kind = parseChoice(body.kind, 'Type', ['image', 'git', 'compose', 'database'])
    const name = parseSlug(body.name, 'Nom')
    const given = parseEnv(body.env ?? {})
    const input = parseServiceInput(kind, body, undefined, given)
    const env = { ...given, ...(kind === 'database' ? databaseEnv(input.config.engine!, randomToken(24)) : {}) }
    if (input.config.url && !config.allowPrivateGit) await assertPublicGitUrl(input.config.url)
    const { connection, appConnection, gitToken } = await gitAccess(body, req.user.id, input.config.url)
    const hookSecret = randomToken()
    const environment = await environmentOf(project.id, body.environmentId)
    const service = await transaction(async (db) => {
      const { user, limits } = await lockUser(req.user.id, db)
      assertAccountActive(user)
      await assertServiceFits(db, user, limits, {
        ...input,
        volumesMb: input.volumes.reduce((x, v) => x + v.sizeMb, 0),
        isNew: true,
      })
      const created = await queryOne(
        `INSERT INTO services(project_id, user_id, name, kind, config, env_enc, git_token_enc, hook_secret_enc, cpu, memory_mb, auto_deploy, environment_id, git_connection_id, desired) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'stopped') ON CONFLICT DO NOTHING RETURNING *`,
        [
          project.id,
          user.id,
          name,
          kind,
          JSON.stringify(input.config),
          encryptJson(env),
          gitToken ? encrypt(gitToken) : null,
          encrypt(hookSecret),
          input.cpu,
          input.memoryMb,
          body.autoDeploy !== false,
          environment.id,
          appConnection,
        ],
        db,
      )
      if (!created) return badRequest('Un service porte déjà ce nom')
      for (const volume of input.volumes) await addVolume(db, created, volume)
      if (body.address === true) await addPlatformAddress(db, created)
      return created
    })
    await audit(req, 'service.creer', service.id, { kind })
    // La forge doit pouvoir joindre la plateforme : sinon le webhook reste à poser à la main.
    let hookInstalled = await installWebhook(connection, input.config.url, service.id, hookSecret)
    const deployment = body.deploy === false ? null : (await deployService(service, 'création')).id
    // L'application GitHub reçoit les push sans webhook à poser, si elle est joignable.
    if (appConnection) hookInstalled = await pushAnnounced(appConnection)
    return { id: service.id, deployment, hookInstalled }
  })

  /** Le jeton vient du compte connecté, sinon de celui qui est saisi. */
  async function gitAccess(body: any, userId: string, url?: string) {
    const connection = body.connectionId ? await ownConnection(String(body.connectionId), userId) : undefined
    const picked = connection && url ? tokenFor(connection, url) : undefined
    // Avec l'application GitHub, rien à copier : le jeton est demandé à chaque déploiement.
    const appConnection = picked && connection!.app ? connection!.row.id : null
    const gitToken = appConnection
      ? undefined
      : (picked ?? (body.gitToken ? parseString(body.gitToken, 'Jeton Git', 500) : undefined))
    return { connection, appConnection, gitToken }
  }

  async function installWebhook(
    connection: Awaited<ReturnType<typeof ownConnection>> | undefined,
    url: string | undefined,
    serviceId: string,
    secret: string,
  ) {
    if (!connection || connection.app || !url) return false
    return createWebhook(connection, repositoryPath(url), `${config.publicUrl}/hooks/${serviceId}`, secret)
      .then(() => true)
      .catch((error) => {
        console.error('webhook :', error.message)
        return false
      })
  }

  /** Une application reprise de Dokploy a son propre webhook. */
  async function pushAnnounced(connectionId: string | null) {
    if (!connectionId) return false
    const connection = await queryOne('SELECT app_enc FROM git_connections WHERE id = $1', [connectionId])
    return !!connection?.app_enc || !!(await githubApp())?.webhooks
  }

  const sizeAdvice = (service: Row, units: { oomKilled: boolean }[]) =>
    advise(
      { cpu: Number(service.cpu), memoryMb: service.memory_mb },
      { ...measuredUsage(service.id), oomKilled: units.some((unit) => unit.oomKilled) },
    )

  app.get<ApiRequest>('/api/services/:id', async (req) => {
    const service = await findShared('services', req.params.id, req.user.id, 'viewer')
    const server = await getServerId(service)
    service.busy = !!(await queryOne(
      "SELECT 1 FROM deployments WHERE service_id = $1 AND status IN ('queued','building','deploying')",
      [service.id],
    ))
    // Un lecteur voit l'état et les journaux, jamais les secrets.
    const secrets = service.access !== 'viewer'
    const env = secrets && service.env_enc ? JSON.parse(decrypt(service.env_enc)) : {}
    const password = databasePassword(env)
    const view = serviceView(service, server)
    return {
      ...view,
      advice: view.state === 'en marche' && service.kind !== 'compose' ? sizeAdvice(service, view.units) : null,
      env,
      access: service.access,
      maintenance: service.maintenance,
      maintenancePage: { title: service.maintenance_title ?? '', message: service.maintenance_message ?? '' },
      redirects: service.redirects,
      mainDomain: service.main_domain,
      protection:
        secrets && service.auth_enc
          ? { user: service.auth_user ?? SITE_USER, password: decrypt(service.auth_enc) }
          : secrets
            ? null
            : undefined,
      compose:
        secrets && service.kind === 'compose' && service.config.composeEnc ? decrypt(service.config.composeEnc) : undefined,
      connection: secrets && service.kind === 'database' ? databaseUrl(service, password) : undefined,
      hasGitToken: service.access === 'owner' && !!service.git_token_enc,
      connectionId: service.access === 'owner' ? service.git_connection_id : null,
      // L'application GitHub annonce les push elle-même.
      pushAnnounced: await pushAnnounced(service.git_connection_id),
      hook:
        service.access === 'owner' && service.config.url
          ? { url: `${config.publicUrl}/hooks/${service.id}`, secret: decrypt(service.hook_secret_enc) }
          : undefined,
      domains: (await queryMany('SELECT * FROM domains WHERE service_id = $1 ORDER BY created_at', [service.id])).map(
        (domain) => ({
          id: domain.id,
          hostname: domain.hostname,
          platform: domain.platform,
          certificateExpiresAt: domain.cert_expires_at,
          verified: domain.verified,
          url: appUrl(domain.hostname, domain.path, domain.https),
          unit: domain.unit,
          port: domain.port,
          path: domain.path,
          internalPath: domain.internal_path,
          stripPath: domain.strip_path,
          https: domain.https,
          enabled: domain.enabled,
          record:
            domain.verified || service.access !== 'owner'
              ? undefined
              : { name: `_nkserv.${domain.hostname}`, value: domain.token },
        }),
      ),
      // La fin des adresses que nkserv peut générer pour ce service.
      domainSuffix: appsDomainOf((await queryOne('SELECT name FROM servers WHERE id = $1', [server]))!.name),
      // Les conteneurs qu'un domaine peut viser, pour un fichier Compose.
      targets: service.kind === 'compose' ? composeTargets(service) : [],
      volumes: await queryMany(
        'SELECT id, name, mount_path AS path, size_mb AS "sizeMb", used_mb AS "usedMb" FROM volumes WHERE service_id = $1',
        [service.id],
      ),
      backups: await queryMany(
        'SELECT id, volume_id AS "volumeId", status, size_mb AS "sizeMb", error, offsite_key IS NOT NULL AS offsite, offsite_error AS "offsiteError", created_at AS "createdAt" FROM backups WHERE service_id = $1 ORDER BY created_at DESC',
        [service.id],
      ),
      deployments: (
        await queryMany('SELECT * FROM deployments WHERE service_id = $1 ORDER BY created_at DESC LIMIT 30', [service.id])
      ).map(deploymentView),
    }
  })

  app.patch<ApiRequest>('/api/services/:id', async (req) => {
    const service = await findShared('services', req.params.id, req.user.id, 'developer')
    const changed = Object.keys(req.body ?? {})
    if (service.access !== 'owner' && changed.some((field) => field !== 'env'))
      throw new HttpError(403, 'Seul le propriétaire change les réglages et les ressources')
    const body = req.body ?? {}
    // Une application passe d'un dépôt à une image, et inversement. Les autres types ne changent pas.
    const kind =
      body.kind !== undefined && ['git', 'image'].includes(service.kind)
        ? parseChoice(body.kind, 'Type', ['git', 'image'])
        : service.kind
    const input = parseServiceInput(kind, body, service, body.env === undefined ? undefined : parseEnv(body.env))
    if (input.config.url && !config.allowPrivateGit) await assertPublicGitUrl(input.config.url)
    const replicas = body.replicas === undefined ? service.replicas : parseInteger(body.replicas, 'Instances', 1, 5)
    if (replicas > 1) {
      if (!['git', 'image'].includes(kind)) badRequest('Plusieurs instances : services Git et image seulement')
      if (input.volumes.length || (await queryOne('SELECT 1 FROM volumes WHERE service_id = $1', [service.id])))
        badRequest('Un service avec un volume n’a qu’une instance : deux copies écriraient les mêmes fichiers')
    }
    const env =
      body.env === undefined
        ? service.env_enc
        : encryptJson({
            ...parseEnv(body.env),
            ...(service.kind === 'database' ? pickDb(JSON.parse(decrypt(service.env_enc))) : {}),
          })
    const picked = body.connectionId ? await gitAccess(body, service.user_id, input.config.url) : undefined
    const token = picked
      ? picked.gitToken
        ? encrypt(picked.gitToken)
        : null
      : body.gitToken === undefined
        ? service.git_token_enc
        : body.gitToken
          ? encrypt(parseString(body.gitToken, 'Jeton Git', 500))
          : null
    const connectionId = picked ? picked.appConnection : body.gitToken || kind === 'image' ? null : service.git_connection_id
    await transaction(async (db) => {
      const { user, limits } = await lockUser(service.user_id, db)
      const known = (await queryMany('SELECT name FROM volumes WHERE service_id = $1', [service.id], db)).map((v) => v.name)
      const fresh = input.volumes.filter((v) => !known.includes(v.name))
      await assertServiceFits(db, user, limits, {
        memoryMb: service.desired === 'running' ? input.memoryMb * replicas : 0,
        cpu: input.cpu,
        volumesMb: fresh.reduce((x, v) => x + v.sizeMb, 0),
        isNew: false,
        serviceId: service.id,
      })
      for (const volume of fresh) await addVolume(db, service, volume)
      await db.query(
        'UPDATE services SET config = $2, env_enc = $3, cpu = $4, memory_mb = $5, auto_deploy = $6, git_token_enc = $7, replicas = $8, git_connection_id = $9, kind = $10 WHERE id = $1',
        [
          service.id,
          JSON.stringify(input.config),
          env,
          input.cpu,
          input.memoryMb,
          typeof body.autoDeploy === 'boolean' ? body.autoDeploy : service.auto_deploy,
          token,
          replicas,
          connectionId,
          kind,
        ],
      )
      // La source vient d'être choisie : l'adresse suit, sans étape de plus.
      const reachable = isConfigured(service.kind, service.config)
      if (
        body.address === true &&
        !reachable &&
        !(await queryOne('SELECT 1 FROM domains WHERE service_id = $1', [service.id], db))
      )
        await addPlatformAddress(db, { ...service, kind, config: input.config })
    })
    if (picked) await installWebhook(picked.connection, input.config.url, service.id, decrypt(service.hook_secret_enc))
    await audit(req, 'service.modifier', service.id, { champs: Object.keys(body) })
    return { ok: true }
  })

  const pickDb = (env: Record<string, string>) =>
    Object.fromEntries(Object.entries(env).filter(([key]) => DATABASE_KEYS.test(key)))

  // Mot de passe généré, ou choisi et long : le proxy ne limite pas les essais répétés.
  app.put<ApiRequest>('/api/services/:id/protection', async (req) => {
    const service = await findOwned('services', req.params.id, req.user.id)
    const body = req.body ?? {}
    let user: string | null = null
    let password: string | null = null
    if (body.enabled === true) {
      user = body.user ? String(body.user).trim() : (service.auth_user ?? null)
      if (user && !/^[A-Za-z0-9._@-]{1,64}$/.test(user)) badRequest('Identifiant : lettres, chiffres et . _ @ - seulement')
      const chosen = body.password ? String(body.password) : ''
      if (chosen && (chosen.length < 10 || chosen.length > 100)) badRequest('Mot de passe : 10 à 100 caractères')
      // Sans nouveau mot de passe, celui en place reste.
      password = chosen ? encrypt(chosen) : (service.auth_enc ?? encrypt(randomToken(18)))
    }
    await queryMany('UPDATE services SET auth_enc = $2, auth_user = $3 WHERE id = $1', [service.id, password, user])
    await audit(req, 'service.proteger', service.id, { active: !!password })
    return { ok: true }
  })

  app.delete<ApiRequest>('/api/services/:id', async (req) => {
    const service = await findOwned('services', req.params.id, req.user.id)
    await assertNoActiveDeployment(service.id)
    const volumes = await queryMany('SELECT id FROM volumes WHERE service_id = $1', [service.id])
    if (volumes.length && req.query.volumes !== 'supprimer')
      throw new HttpError(409, 'Ce service a des volumes : confirmer la suppression des données')
    await destroyService(service)
    await audit(req, 'service.supprimer', service.id, { nom: service.name })
    return { ok: true }
  })

  app.post<ApiRequest>('/api/services/:id/:action(^(?:start|stop|restart)$)', async (req) => {
    const service = await findShared('services', req.params.id, req.user.id, 'developer')
    const action = (req.params as any).action as string
    const serverId = await getServerId(service)
    await assertNoActiveDeployment(service.id)
    if (action !== 'stop')
      await transaction(async (db) => {
        const { user, limits } = await lockUser(service.user_id, db)
        assertAccountActive(user)
        await assertServiceFits(db, user, limits, {
          memoryMb: service.memory_mb * service.replicas,
          cpu: Number(service.cpu),
          volumesMb: 0,
          isNew: false,
          serviceId: service.id,
        })
        await db.query("UPDATE services SET desired = 'running', asleep = false, last_activity = now() WHERE id = $1", [
          service.id,
        ])
      })
    else await queryMany("UPDATE services SET desired = 'stopped', asleep = false WHERE id = $1", [service.id])
    const deploymentId = service.current_deployment ?? undefined
    await (action === 'restart'
      ? askAgent(serverId, 'restart', { serviceId: service.id, deploymentId })
      : askAgent(serverId, 'setRunning', { serviceId: service.id, run: action === 'start', deploymentId }))
    await audit(req, `service.${action}`, service.id)
    return { ok: true }
  })

  app.get<ApiRequest>('/api/services/:id/logs', async (req, reply) => {
    const service = await findShared('services', req.params.id, req.user.id, 'viewer')
    const serverId = await getServerId(service)
    const out = openEventStream(req, reply)
    const query = req.query as Record<string, string | undefined>
    const tail = [200, 1000, 5000].find((value) => String(value) === query.tail) ?? 200
    const minutes = [15, 60, 1440].find((value) => String(value) === query.minutes)
    const since = minutes ? Math.floor(Date.now() / 1000) - minutes * 60 : undefined
    const unit = query.unit ? parseSlug(query.unit, 'Conteneur') : undefined
    const call = callAgent(serverId, 'logs', { serviceId: service.id, unit, tail, since }, (e) => out.line(e.line))
    call.done.catch((e) => out.line(`[nkserv] ${e.message}`)).finally(out.done)
    await out.end
    void askAgent(serverId, 'stopStream', { id: call.id }).catch(() => {})
  })
}
