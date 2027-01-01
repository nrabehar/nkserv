import type { FastifyInstance } from 'fastify'
import { randomToken, sha256 } from '../../core/crypto.ts'
import { queryMany, queryOne } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { badRequest, parseChoice, parseNumber, parseSlug, parseString, UUID_TEXT } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { resetAccess } from '../auth/access.service.ts'
import { deleteAccount } from './delete-account.ts'
import { hashPassword } from '../auth/password.ts'
import { createPasswordLink } from '../auth/recovery.service.ts'
import { emailAvailable, sendMail } from '../notifications/delivery.ts'
import { PLAN_COLUMNS } from '../billing/plans.service.ts'
import { enforceSubscriptions } from '../billing/subscription.service.ts'
import { dokployBusy } from '../dokploy/dokploy.service.ts'
import { applyLimitsToServers } from '../quotas/apply-limits.ts'
import { getUsage, LIMIT_KEYS, mergeLimits } from '../quotas/quotas.service.ts'
import { resetLimits } from '../quotas/reset-limits.ts'
import { config } from '../../core/config.ts'
import { readSession } from '../auth/session.ts'
import { isServerOnline } from '../servers/agent-hub.ts'
import { appsDomainOf, LOCAL_SERVER } from '../servers/apps-domain.ts'
import { serverWarnings } from '../servers/server-warnings.ts'
import { serviceView } from '../services/service.view.ts'

export async function adminRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req) => {
    if (req.user.role !== 'admin' || req.via !== 'session') throw new HttpError(403, 'Réservé à l’administrateur')
  })

  app.get('/api/admin', async () => ({
    users: await Promise.all(
      (
        await queryMany(
          'SELECT u.*, p.name AS plan_name, p.limits FROM users u JOIN plans p ON p.id = u.plan_id WHERE u.deleted_at IS NULL ORDER BY u.created_at',
        )
      ).map(async (user) => ({
        id: user.id,
        email: user.email,
        role: user.role,
        totp: user.totp_enabled,
        planId: user.plan_id,
        plan: user.plan_name,
        status: user.status,
        suspendReason: user.suspend_reason,
        paidUntil: user.paid_until,
        overrides: user.limit_overrides,
        limits: mergeLimits(user),
        usage: await getUsage(user.id),
      })),
    ),
    plans: await queryMany(`SELECT ${PLAN_COLUMNS} FROM plans ORDER BY price, name`),
    servers: (
      await queryMany(
        "SELECT s.*, (SELECT coalesce(sum(x.memory_mb * x.replicas),0) FROM services x JOIN projects p ON p.id = x.project_id WHERE p.server_id = s.id AND x.desired = 'running')::int AS reserved FROM servers s ORDER BY name",
      )
    ).map((server) => ({
      id: server.id,
      name: server.name,
      online: isServerOnline(server.id),
      info: server.info,
      lastSeen: server.last_seen,
      reservedMb: server.reserved,
      warnings: serverWarnings(server.info),
      testMachine: String(server.info.os ?? '').includes('Docker Desktop'),
    })),
    audit: await queryMany(
      'SELECT a.id, u.email, o.email AS account, a.action, a.target, a.ip, a.at FROM audit_log a LEFT JOIN users u ON u.id = a.user_id LEFT JOIN users o ON o.id = a.account_id ORDER BY a.id DESC LIMIT 100',
    ),
  }))

  const limitsOf = (input: any, full: boolean) => {
    const out: Record<string, number> = {}
    for (const name of Object.keys(input ?? {})) if (!LIMIT_KEYS.includes(name as any)) badRequest(`Limite inconnue : ${name}`)
    for (const name of LIMIT_KEYS)
      if (input?.[name] !== undefined) out[name] = parseNumber(input[name], name, 0, 1e9)
      else if (full) badRequest(`Limite manquante : ${name}`)
    return out
  }

  app.post<ApiRequest>('/api/admin/users', async (req) => {
    const email = parseString(req.body?.email, 'Adresse').toLowerCase()
    // Sans mot de passe, la personne le choisit elle-même avec un lien d'invitation.
    const invited = req.body?.password === undefined
    const password = invited ? randomToken() : String(req.body.password)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) badRequest('Adresse invalide')
    if (password.length < 12) badRequest('Mot de passe : 12 caractères au moins')
    const user = await queryOne(
      'INSERT INTO users(email, password_hash, plan_id) SELECT $1,$2,id FROM plans WHERE id = $3 ON CONFLICT DO NOTHING RETURNING id',
      [email, await hashPassword(password), parseString(req.body?.planId, 'Offre')],
    )
    if (!user) badRequest('Adresse déjà utilisée ou offre inconnue')
    await audit(req, 'admin.utilisateur.creer', user!.id)
    if (!invited) return user
    const link = await createPasswordLink(user!.id, 72)
    const text = `Un compte nkserv vient d’être créé pour vous. Choisissez votre mot de passe (lien valable 3 jours) :\n${link}`
    // Le lien est aussi rendu à l'administrateur : l'envoi peut échouer ou ne pas être réglé.
    const sent = emailAvailable
      ? await sendMail(email, 'nkserv : votre compte', text).then(
          () => true,
          () => false,
        )
      : false
    return { id: user!.id, link, sent }
  })

  app.patch<ApiRequest>('/api/admin/users/:id', async (req) => {
    const body = req.body ?? {}
    const user =
      (await queryOne('SELECT * FROM users WHERE id = $1 AND deleted_at IS NULL', [req.params.id])) ??
      badRequest('Utilisateur introuvable')
    // Une offre gratuite n'a pas de date de fin. Une autre offre apporte ses propres limites.
    if (body.planId)
      await queryMany(
        `UPDATE users u SET plan_id = p.id, paid_until = CASE WHEN p.price = 0 THEN NULL ELSE u.paid_until END,
         limit_overrides = CASE WHEN u.plan_id = p.id THEN u.limit_overrides ELSE '{}' END
         FROM plans p WHERE u.id = $1 AND p.id = $2`,
        [user.id, body.planId],
      )
    // `null` : offre accordée sans date de fin.
    if (body.paidUntil !== undefined) {
      const end = body.paidUntil === null ? null : new Date(parseString(body.paidUntil, 'Date de fin', 30))
      if (end && Number.isNaN(end.getTime())) badRequest('Date de fin invalide')
      await queryMany('UPDATE users SET paid_until = $2 WHERE id = $1', [user.id, end])
    }
    if (body.overrides)
      await queryMany('UPDATE users SET limit_overrides = $2 WHERE id = $1', [
        user.id,
        JSON.stringify(limitsOf(body.overrides, false)),
      ])
    if (body.status) {
      if (user.id === req.user.id) badRequest('Impossible de suspendre son propre compte')
      const status = parseChoice(body.status, 'État', ['active', 'suspended'])
      await queryMany('UPDATE users SET status = $2, suspend_reason = $3 WHERE id = $1', [
        user.id,
        status,
        status === 'suspended' ? 'Suspendu par l’administrateur' : null,
      ])
    }
    await audit(req, 'admin.utilisateur.modifier', user.id, body)
    await enforceSubscriptions(user.id)
    await applyLimitsToServers(user.id)
    return { ok: true }
  })

  // Sans `ids`, tous les comptes.
  app.get<ApiRequest>('/api/admin/users/:id/services', async (req) => {
    if (!UUID_TEXT.test(req.params.id)) badRequest('Utilisateur introuvable')
    const services = await queryMany(
      `SELECT s.*, p.name AS project, p.server_id,
         EXISTS(SELECT 1 FROM deployments d WHERE d.service_id = s.id AND d.status IN ('queued','building','deploying')) AS busy
       FROM services s JOIN projects p ON p.id = s.project_id WHERE s.user_id = $1 ORDER BY p.name, s.name`,
      [req.params.id],
    )
    return services.map((service) => {
      const { id, name, state } = serviceView(service, service.server_id)
      return { id, name, state, project: service.project }
    })
  })

  /** La session passe sur ce compte : tout se règle comme si la personne le faisait, sauf son accès. */
  app.post<ApiRequest>('/api/admin/users/:id/act', async (req) => {
    const user =
      (UUID_TEXT.test(req.params.id) &&
        (await queryOne('SELECT id FROM users WHERE id = $1 AND deleted_at IS NULL', [req.params.id]))) ||
      badRequest('Utilisateur introuvable')
    if (user.id === req.user.id) badRequest('C’est déjà votre compte')
    await queryMany('UPDATE sessions SET acting_as = $2 WHERE token_hash = $1', [sha256(readSession(req)!), user.id])
    await queryMany("INSERT INTO audit_log(user_id, account_id, action, target, ip) VALUES ($1,$2,'admin.compte.gerer',$3,$4)", [
      req.user.id,
      user.id,
      user.id,
      req.ip,
    ])
    return { ok: true }
  })

  app.post<ApiRequest>('/api/admin/limits/reset', async (req) => {
    if (dokployBusy()) throw new HttpError(409, 'La reprise de Dokploy est en cours : réessayez quand elle est finie')
    const { ids } = req.body ?? {}
    if (ids !== undefined && !(Array.isArray(ids) && ids.every((id) => UUID_TEXT.test(String(id))))) badRequest('Compte inconnu')
    const result = await resetLimits(ids, req.body?.force === true)
    for (const id of result.reset) await audit(req, 'admin.limites.offre', id)
    return result
  })

  app.delete<ApiRequest>('/api/admin/users/:id', async (req) => {
    if (req.params.id === req.user.id) badRequest('Impossible de supprimer son propre compte')
    const user = await queryOne('SELECT id, email FROM users WHERE id = $1 AND deleted_at IS NULL', [req.params.id])
    if (!user) badRequest('Utilisateur introuvable')
    await deleteAccount(user!.id)
    await audit(req, 'admin.utilisateur.supprimer', user!.id, { adresse: user!.email })
    return { ok: true }
  })

  app.post<ApiRequest>('/api/admin/users/:id/access', async (req) => {
    // Son propre accès se change depuis la page Compte, qui exige le mot de passe actuel.
    if (req.params.id === req.user.id) badRequest('Utilisez la page Compte pour votre propre accès')
    const password = req.body?.password === undefined ? undefined : String(req.body.password)
    const disableTotp = req.body?.disableTotp === true
    if (password === undefined && !disableTotp) badRequest('Rien à changer')
    if (password !== undefined && password.length < 12) badRequest('Mot de passe : 12 caractères au moins')
    if (!(await resetAccess(req.params.id, { password, disableTotp }))) badRequest('Utilisateur introuvable')
    await audit(req, 'admin.acces', req.params.id, { motDePasse: password !== undefined, doubleFacteur: disableTotp })
    return { ok: true }
  })

  const planValues = (body: any) => [
    JSON.stringify(limitsOf(body?.limits, true)),
    parseNumber(body?.price, 'Prix par mois', 0, 1e9),
    body?.offered !== false,
  ]

  app.put<ApiRequest>('/api/admin/plans/:id', async (req) => {
    await queryMany('UPDATE plans SET limits = $2, price = $3, offered = $4 WHERE id = $1', [
      req.params.id,
      ...planValues(req.body),
    ])
    await audit(req, 'admin.offre.modifier', req.params.id)
    for (const user of await queryMany('SELECT id FROM users WHERE plan_id = $1 AND deleted_at IS NULL', [req.params.id]))
      await applyLimitsToServers(user.id)
    return { ok: true }
  })

  app.post<ApiRequest>(
    '/api/admin/plans',
    async (req) =>
      (await queryOne(
        'INSERT INTO plans(name, limits, price, offered) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id',
        [parseString(req.body?.name, 'Nom', 60), ...planValues(req.body)],
      )) ?? badRequest('Nom déjà utilisé'),
  )

  app.post<ApiRequest>('/api/admin/servers', async (req) => {
    const token = randomToken()
    const server =
      (await queryOne('INSERT INTO servers(name, token_hash) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING id', [
        parseSlug(req.body?.name, 'Nom'),
        sha256(token),
      ])) ?? badRequest('Nom déjà utilisé')
    await audit(req, 'admin.serveur.creer', server.id)
    return { id: server.id, ...installation(req.body.name, token) }
  })

  // Le jeton n'est montré qu'une fois : en demander un autre annule le précédent.
  app.post<ApiRequest>('/api/admin/servers/:id/token', async (req) => {
    const token = randomToken()
    const server = await queryOne('UPDATE servers SET token_hash = $2 WHERE id = $1 AND name <> $3 RETURNING name', [
      knownId(req.params.id),
      sha256(token),
      LOCAL_SERVER,
    ])
    if (!server) badRequest('Serveur inconnu')
    await audit(req, 'admin.serveur.jeton', req.params.id)
    return installation(server!.name, token)
  })

  app.delete<ApiRequest>('/api/admin/servers/:id', async (req) => {
    const id = knownId(req.params.id)
    if (await queryOne('SELECT 1 FROM projects WHERE server_id = $1', [id])) badRequest('Ce serveur héberge encore des projets')
    if (await queryOne('SELECT 1 FROM deployments WHERE server_id = $1', [id])) {
      // L'historique le désigne : on le désactive sans le supprimer.
      await queryMany('UPDATE servers SET enabled = false WHERE id = $1 AND name <> $2', [id, LOCAL_SERVER])
    } else await queryMany('DELETE FROM servers WHERE id = $1 AND name <> $2', [id, LOCAL_SERVER])
    await audit(req, 'admin.serveur.retirer', id)
    return { ok: true }
  })
}

/** Ce qu'il faut faire sur la nouvelle machine. Sans adresse https, elle ne peut pas joindre la plateforme. */
function installation(name: string, token: string) {
  const reachable = config.publicUrl.startsWith('https://')
  const email = '<votre adresse e-mail>'
  return {
    token,
    command: reachable
      ? `git clone ${config.updates.url || '<adresse du dépôt nkserv>'} nkserv && sudo ./nkserv/deploy/install-agent.sh --platform ${new URL(config.publicUrl).origin} --token ${token} --email ${email}`
      : null,
    platformUrl: config.publicUrl,
    dns: `*.${appsDomainOf(name)}`,
  }
}

const knownId = (id: string) => (UUID_TEXT.test(id) ? id : badRequest('Serveur inconnu'))
