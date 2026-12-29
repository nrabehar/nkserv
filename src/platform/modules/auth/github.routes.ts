// Connexion avec GitHub, pour un compte qui existe déjà : la même adresse vérifiée chez GitHub.
import type { FastifyInstance, FastifyReply } from 'fastify'
import { config } from '../../core/config.ts'
import { randomToken, safeEqual } from '../../core/crypto.ts'
import { queryMany, queryOne } from '../../core/database.ts'
import { emailAvailable } from '../notifications/delivery.ts'
import { createSession, setSessionCookie, throttle } from './login.service.ts'
import { isSecure } from './session.ts'

const STATE = 'nkserv-oauth'
const enabled = () => !!(config.github.clientId && config.github.clientSecret)
const apiBase = () => (config.github.url === 'https://github.com' ? 'https://api.github.com' : `${config.github.url}/api/v3`)

const back = (reply: FastifyReply, error?: string) => reply.redirect(`${config.publicUrl}/${error ? `?connexion=${error}` : ''}`)

async function verifiedEmail(code: string): Promise<string | undefined> {
  const signal = AbortSignal.timeout(10_000)
  const answer = await fetch(`${config.github.url}/login/oauth/access_token`, {
    method: 'POST',
    signal,
    headers: { accept: 'application/json' },
    body: new URLSearchParams({ client_id: config.github.clientId!, client_secret: config.github.clientSecret!, code }),
  })
  const { access_token: token } = (await answer.json()) as { access_token?: string }
  if (!token) return undefined
  const emails = await fetch(`${apiBase()}/user/emails`, {
    signal,
    headers: { authorization: `Bearer ${token}`, 'user-agent': 'nkserv', accept: 'application/json' },
  })
  const list = (await emails.json()) as { email: string; primary: boolean; verified: boolean }[]
  return list.find((entry) => entry.primary && entry.verified)?.email.toLowerCase()
}

export async function githubLoginRoutes(app: FastifyInstance) {
  app.get('/api/auth/providers', async () => ({ github: enabled(), email: emailAvailable }))

  app.get('/api/auth/github', async (req, reply) => {
    if (!enabled()) return back(reply)
    throttle(`ip:${req.ip}`, 30)
    const state = randomToken()
    reply.setCookie(STATE, state, { path: '/api/auth', httpOnly: true, sameSite: 'lax', secure: isSecure(req), maxAge: 600 })
    const query = new URLSearchParams({
      client_id: config.github.clientId!,
      redirect_uri: `${config.publicUrl}/api/auth/github/callback`,
      scope: 'user:email',
      state,
    })
    return reply.redirect(`${config.github.url}/login/oauth/authorize?${query}`)
  })

  app.get<{ Querystring: { code?: string; state?: string } }>('/api/auth/github/callback', async (req, reply) => {
    const expected = req.cookies[STATE] ?? ''
    reply.clearCookie(STATE, { path: '/api/auth' })
    if (!enabled() || !expected || !safeEqual(String(req.query.state ?? ''), expected) || !req.query.code)
      return back(reply, 'refusee')
    const email = await verifiedEmail(req.query.code).catch(() => undefined)
    const user = email ? await queryOne('SELECT id, totp_enabled FROM users WHERE email = $1', [email]) : undefined
    if (!user) return back(reply, 'inconnue')
    // La double authentification ne se contourne pas.
    if (user.totp_enabled) return back(reply, 'double')
    setSessionCookie(reply, await createSession(user.id, { ip: req.ip, userAgent: req.headers['user-agent'] }))
    await queryMany('INSERT INTO audit_log(user_id, action, ip) VALUES ($1,$2,$3)', [user.id, 'connexion.github', req.ip])
    return back(reply)
  })
}
