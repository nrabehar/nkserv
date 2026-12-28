import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { config } from '../../core/config.ts'
import { decrypt, encrypt, randomToken } from '../../core/crypto.ts'
import { type Db, queryMany, queryOne, type Row, transaction } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest, openEventStream } from '../../core/http.ts'
import { findOwned } from '../../core/ownership.ts'
import { badRequest, parseChoice, parseSlug, parseString } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { databaseEnv, databaseUrl } from '../databases/engines.ts'
import { enqueueDeployment } from '../deployments/deployment.service.ts'
import { deploymentView } from '../deployments/deployment.view.ts'
import { appUrl } from '../domains/app-url.ts'
import { assertPublicGitUrl } from '../git/git-url.ts'
import { assertAccountActive, assertServiceFits, lockUser } from '../quotas/quotas.service.ts'
import { askAgent, callAgent } from '../servers/agent-hub.ts'
import { parseCompose } from './compose.parser.ts'
import { assertNoActiveDeployment, encryptJson, getServerId } from './service.helpers.ts'
import { parseServiceInput } from './service.input.ts'
import { parseEnv } from './service.validation.ts'
import { serviceView } from './service.view.ts'

export async function servicesRoutes(app: FastifyInstance) {
  app.post<ApiRequest>('/api/projects/:id/services', async (req) => {
    const project = await findOwned('projects', req.params.id, req.user.id)
    const body = req.body ?? {}
    const kind = parseChoice(body.kind, 'Type', ['image', 'git', 'compose', 'database'])
    const name = parseSlug(body.name, 'Nom')
    const input = parseServiceInput(kind, body)
    const password = randomToken(24)
    const env = { ...parseEnv(body.env ?? {}), ...(kind === 'database' ? databaseEnv(input.config.engine!, password) : {}) }
    if (kind === 'git' && !config.allowPrivateGit) await assertPublicGitUrl(input.config.url!)
    const service = await transaction(async (db) => {
      const { user, limits } = await lockUser(req.user.id, db)
      assertAccountActive(user)
      await assertServiceFits(db, user, limits, {
        ...input,
        volumesMb: input.volumes.reduce((x, v) => x + v.sizeMb, 0),
        isNew: true,
      })
      const created = await queryOne(
        `INSERT INTO services(project_id, user_id, name, kind, config, env_enc, git_token_enc, hook_secret_enc, cpu, memory_mb, auto_deploy, desired) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'stopped') ON CONFLICT DO NOTHING RETURNING *`,
        [
          project.id,
          user.id,
          name,
          kind,
          JSON.stringify(input.config),
          encryptJson(env),
          body.gitToken ? encrypt(parseString(body.gitToken, 'Jeton Git', 500)) : null,
          encrypt(randomToken()),
          input.cpu,
          input.memoryMb,
          body.autoDeploy !== false,
        ],
        db,
      )
      if (!created) return badRequest('Un service porte déjà ce nom')
      for (const volume of input.volumes) await addVolume(db, created, volume)
      if (
        kind === 'compose'
          ? parseCompose(decrypt(input.config.composeEnc!), { cpu: 1, memoryMb: 64 }).some((u) => u.port)
          : input.config.port
      )
        await db.query(
          'INSERT INTO domains(service_id, user_id, hostname, platform, verified, token) VALUES ($1,$2,$3,true,true,$4)',
          [created.id, user.id, `${name}-${randomUUID().slice(0, 8)}.${config.appsDomain}`, ''],
        )
      return created
    })
    await audit(req, 'service.creer', service.id, { kind })
    return { id: service.id, deployment: body.deploy === false ? null : (await enqueueDeployment(service, 'création')).id }
  })

  const addVolume = (db: Db, service: Row, volume: { name: string; path: string; sizeMb: number }) =>
    db.query(
      'INSERT INTO volumes(service_id, user_id, name, mount_path, size_mb) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
      [service.id, service.user_id, volume.name, volume.path, volume.sizeMb],
    )

  app.get<ApiRequest>('/api/services/:id', async (req) => {
    const service = await findOwned('services', req.params.id, req.user.id)
    const server = await getServerId(service)
    service.busy = !!(await queryOne(
      "SELECT 1 FROM deployments WHERE service_id = $1 AND status IN ('queued','building','deploying')",
      [service.id],
    ))
    const env = service.env_enc ? JSON.parse(decrypt(service.env_enc)) : {}
    const password = env.POSTGRES_PASSWORD ?? env.MYSQL_ROOT_PASSWORD ?? env.REDIS_PASSWORD
    return {
      ...serviceView(service, server),
      env,
      compose: service.kind === 'compose' ? decrypt(service.config.composeEnc) : undefined,
      connection: service.kind === 'database' ? databaseUrl(service, password) : undefined,
      hasGitToken: !!service.git_token_enc,
      hook:
        service.kind === 'git'
          ? { url: `${config.publicUrl}/hooks/${service.id}`, secret: decrypt(service.hook_secret_enc) }
          : undefined,
      domains: (await queryMany('SELECT * FROM domains WHERE service_id = $1 ORDER BY created_at', [service.id])).map(
        (domain) => ({
          id: domain.id,
          hostname: domain.hostname,
          platform: domain.platform,
          verified: domain.verified,
          url: appUrl(domain.hostname),
          record: domain.verified ? undefined : { name: `_nkserv.${domain.hostname}`, value: domain.token },
        }),
      ),
      volumes: await queryMany(
        'SELECT id, name, mount_path AS path, size_mb AS "sizeMb", used_mb AS "usedMb" FROM volumes WHERE service_id = $1',
        [service.id],
      ),
      backups: await queryMany(
        'SELECT id, status, size_mb AS "sizeMb", error, created_at AS "createdAt" FROM backups WHERE service_id = $1 ORDER BY created_at DESC',
        [service.id],
      ),
      deployments: (
        await queryMany('SELECT * FROM deployments WHERE service_id = $1 ORDER BY created_at DESC LIMIT 30', [service.id])
      ).map(deploymentView),
    }
  })

  app.patch<ApiRequest>('/api/services/:id', async (req) => {
    const service = await findOwned('services', req.params.id, req.user.id)
    const body = req.body ?? {}
    const input = parseServiceInput(service.kind, body, service)
    if (service.kind === 'git' && !config.allowPrivateGit) await assertPublicGitUrl(input.config.url!)
    const env =
      body.env === undefined
        ? service.env_enc
        : encryptJson({
            ...parseEnv(body.env),
            ...(service.kind === 'database' ? pickDb(JSON.parse(decrypt(service.env_enc))) : {}),
          })
    await transaction(async (db) => {
      const { user, limits } = await lockUser(req.user.id, db)
      const known = (await queryMany('SELECT name FROM volumes WHERE service_id = $1', [service.id], db)).map((v) => v.name)
      const fresh = input.volumes.filter((v) => !known.includes(v.name))
      await assertServiceFits(db, user, limits, {
        memoryMb: service.desired === 'running' ? input.memoryMb : 0,
        cpu: input.cpu,
        volumesMb: fresh.reduce((x, v) => x + v.sizeMb, 0),
        isNew: false,
        serviceId: service.id,
      })
      for (const volume of fresh) await addVolume(db, service, volume)
      await db.query(
        'UPDATE services SET config = $2, env_enc = $3, cpu = $4, memory_mb = $5, auto_deploy = $6, git_token_enc = $7 WHERE id = $1',
        [
          service.id,
          JSON.stringify(input.config),
          env,
          input.cpu,
          input.memoryMb,
          typeof body.autoDeploy === 'boolean' ? body.autoDeploy : service.auto_deploy,
          body.gitToken === undefined
            ? service.git_token_enc
            : body.gitToken
              ? encrypt(parseString(body.gitToken, 'Jeton Git', 500))
              : null,
        ],
      )
    })
    await audit(req, 'service.modifier', service.id, { champs: Object.keys(body) })
    return { ok: true }
  })

  const pickDb = (env: Record<string, string>) =>
    Object.fromEntries(
      Object.entries(env).filter(([key]) => /^(POSTGRES_(PASSWORD|DB)|MYSQL_(ROOT_PASSWORD|DATABASE)|REDIS_PASSWORD)$/.test(key)),
    )

  app.delete<ApiRequest>('/api/services/:id', async (req) => {
    const service = await findOwned('services', req.params.id, req.user.id)
    await assertNoActiveDeployment(service.id)
    const volumes = await queryMany('SELECT id FROM volumes WHERE service_id = $1', [service.id])
    const images = await queryMany(
      "SELECT DISTINCT snapshot->>'image' AS i FROM deployments WHERE service_id = $1 AND image_kept",
      [service.id],
    )
    const backups = await queryMany('SELECT id FROM backups WHERE service_id = $1', [service.id])
    const serverId = await getServerId(service)
    if (volumes.length && req.query.volumes !== 'supprimer')
      throw new HttpError(409, 'Ce service a des volumes : confirmer la suppression des données')
    await askAgent(serverId, 'removeService', {
      serviceId: service.id,
      volumes: volumes.map((v) => v.id),
      images: images.map((i) => i.i),
    })
    for (const backup of backups) await askAgent(serverId, 'removeBackup', { backupId: backup.id })
    await transaction(async (db) => {
      for (const table of ['backups', 'volumes']) await db.query(`DELETE FROM ${table} WHERE service_id = $1`, [service.id])
      await db.query('DELETE FROM services WHERE id = $1', [service.id])
    })
    await audit(req, 'service.supprimer', service.id, { nom: service.name })
    return { ok: true }
  })

  app.post<ApiRequest>('/api/services/:id/:action(^(?:start|stop|restart)$)', async (req) => {
    const service = await findOwned('services', req.params.id, req.user.id)
    const action = (req.params as any).action as string
    const serverId = await getServerId(service)
    await assertNoActiveDeployment(service.id)
    if (action !== 'stop')
      await transaction(async (db) => {
        const { user, limits } = await lockUser(req.user.id, db)
        assertAccountActive(user)
        await assertServiceFits(db, user, limits, {
          memoryMb: service.memory_mb,
          cpu: Number(service.cpu),
          volumesMb: 0,
          isNew: false,
          serviceId: service.id,
        })
        await db.query("UPDATE services SET desired = 'running' WHERE id = $1", [service.id])
      })
    else await queryMany("UPDATE services SET desired = 'stopped' WHERE id = $1", [service.id])
    await (action === 'restart'
      ? askAgent(serverId, 'restart', { serviceId: service.id })
      : askAgent(serverId, 'setRunning', { serviceId: service.id, run: action === 'start' }))
    await audit(req, `service.${action}`, service.id)
    return { ok: true }
  })

  app.get<ApiRequest>('/api/services/:id/logs', async (req, reply) => {
    const service = await findOwned('services', req.params.id, req.user.id)
    const serverId = await getServerId(service)
    const out = openEventStream(req, reply)
    const call = callAgent(serverId, 'logs', { serviceId: service.id }, (e) => out.line(e.line))
    call.done.catch((e) => out.line(`[nkserv] ${e.message}`)).finally(out.done)
    await out.end
    void askAgent(serverId, 'stopStream', { id: call.id }).catch(() => {})
  })
}
