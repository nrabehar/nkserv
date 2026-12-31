// Créer l'application GitHub (administrateur) et connecter un compte (tout utilisateur), sans jeton à saisir.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { config } from '../../core/config.ts'
import { decrypt, encrypt, randomToken, safeEqual } from '../../core/crypto.ts'
import { queryOne } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import type { ApiRequest } from '../../core/http.ts'
import { badRequest } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { isSecure } from '../auth/session.ts'
import { authorizeUrl, githubApp, installUrl, linkInstallations, registerApp } from './github-app.service.ts'
import { appManifest, reachableFromInternet } from './github-manifest.ts'

const COOKIE = 'nkserv-github'
const PATH = '/api/git/github'
type Pending = { purpose: 'create' | 'connect'; state: string; userId: string; expires: number; returnTo: string }

/** Un écran de l'interface, jamais une autre adresse. */
const screen = (value: unknown) =>
  typeof value === 'string' && /^[a-z0-9-]+(\/[a-z0-9-]+){0,3}$/i.test(value) ? value : 'integrations/depots'

/** Le retour de GitHub n'est accepté que dans le navigateur qui a lancé la démarche. */
function remember(reply: FastifyReply, purpose: Pending['purpose'], userId: string, returnTo: unknown): string {
  const pending: Pending = {
    purpose,
    state: randomToken(),
    userId,
    expires: Date.now() + 3_600_000,
    returnTo: screen(returnTo),
  }
  const options = { path: PATH, httpOnly: true, sameSite: 'lax' as const, secure: isSecure(reply.request), maxAge: 3600 }
  reply.setCookie(COOKIE, encrypt(JSON.stringify(pending)), options)
  return pending.state
}

function recall(req: FastifyRequest, purpose: Pending['purpose'], state: unknown): Pending | undefined {
  try {
    const pending: Pending = JSON.parse(decrypt(req.cookies[COOKIE] ?? ''))
    const valid = pending.purpose === purpose && pending.expires > Date.now() && safeEqual(pending.state, String(state ?? ''))
    return valid ? pending : undefined
  } catch {
    return undefined
  }
}

const back = (reply: FastifyReply, outcome: string, returnTo?: string) => {
  reply.clearCookie(COOKIE, { path: PATH })
  return reply.redirect(`${config.publicUrl}/?github=${outcome}#/${screen(returnTo)}`)
}

type Return = { Querystring: { code?: string; state?: string; installation_id?: string; setup_action?: string } }

/** Retours de GitHub : sans session, protégés par le cookie chiffré et l'état. */
export async function githubReturnRoutes(app: FastifyInstance) {
  app.get<Return>(`${PATH}/created`, async (req, reply) => {
    const pending = recall(req, 'create', req.query.state)
    const admin = pending && (await queryOne("SELECT 1 FROM users WHERE id = $1 AND role = 'admin'", [pending.userId]))
    if (!admin || !req.query.code) return back(reply, 'refuse', pending?.returnTo)
    try {
      await registerApp(req.query.code)
    } catch (error) {
      req.log.error(error)
      return back(reply, 'echec', pending.returnTo)
    }
    // Aussitôt créée, l'application s'installe : le choix des dépôts suit sans revenir ici.
    return reply.redirect(await installUrl(remember(reply, 'connect', pending.userId, pending.returnTo)))
  })

  app.get<Return>(`${PATH}/callback`, async (req, reply) => {
    const pending = recall(req, 'connect', req.query.state)
    // Sans autorisation, l'organisation attend l'accord d'un propriétaire.
    if (pending && req.query.setup_action === 'request') return back(reply, 'attente', pending.returnTo)
    if (!pending || !req.query.code) return back(reply, 'refuse', pending?.returnTo)
    let linked: number
    try {
      linked = await linkInstallations(req.query.code, pending.userId)
    } catch (error) {
      req.log.error(error)
      return back(reply, 'echec', pending.returnTo)
    }
    if (linked) return back(reply, 'connecte', pending.returnTo)
    // Autorisé mais installé nulle part : on passe au choix des dépôts, une seule fois.
    if (req.query.installation_id) return back(reply, 'refuse', pending.returnTo)
    return reply.redirect(await installUrl(pending.state))
  })
}

export async function githubAppRoutes(app: FastifyInstance) {
  app.get(PATH, async (req) => {
    const current = await githubApp()
    return {
      app: current && { name: current.name, htmlUrl: current.htmlUrl, webhooks: current.webhooks },
      canCreate: req.user.role === 'admin',
      reachable: reachableFromInternet(config.publicUrl),
    }
  })

  app.post<ApiRequest>('/api/admin/github-app/manifest', async (req, reply) => {
    if (req.user.role !== 'admin' || req.via !== 'session') throw new HttpError(403, 'Réservé à l’administrateur')
    const organization = String(req.body?.organization ?? '').trim()
    if (organization && !/^[a-z\d](?:[a-z\d-]{0,38})$/i.test(organization)) badRequest('Organisation : nom GitHub attendu')
    const state = remember(reply, 'create', req.user.id, req.body?.returnTo)
    const owner = organization ? `organizations/${organization}/settings` : 'settings'
    // Le suffixe évite de tomber sur un nom déjà pris chez GitHub.
    const suffix = randomToken(3).toLowerCase()
    const name = `nkserv-${new URL(config.publicUrl).hostname.slice(0, 20)}-${suffix}`
    await audit(req, 'github.application.creer')
    return {
      action: `${config.github.url}/${owner}/apps/new?state=${state}`,
      manifest: JSON.stringify(appManifest(config.publicUrl, name)),
    }
  })

  app.get<{ Querystring: { ajouter?: string; retour?: string } }>(`${PATH}/connect`, async (req, reply) => {
    if (req.via !== 'session') throw new HttpError(403, 'Action réservée à l’interface web')
    if (!(await githubApp())) return back(reply, 'absente', req.query.retour)
    const state = remember(reply, 'connect', req.user.id, req.query.retour)
    return reply.redirect(req.query.ajouter ? await installUrl(state) : await authorizeUrl(state))
  })
}
