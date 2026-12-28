import type { FastifyInstance } from 'fastify'
import { config } from '../../core/config.ts'
import { sha256 } from '../../core/crypto.ts'
import { queryMany } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { type ApiRequest } from '../../core/http.ts'
import { parseString } from '../../core/validation.ts'
import { login } from './login.service.ts'
import { SECURE_COOKIES, SESSION_COOKIE } from './session.ts'

export async function loginRoutes(app: FastifyInstance) {
  app.post<ApiRequest>('/api/login', async (req, reply) => {
    if (req.headers.origin !== config.publicUrl) throw new HttpError(403, 'Origine refusée')
    const email = parseString(req.body?.email, 'Adresse')
    const token = await login(email, String(req.body?.password ?? ''), req.body?.code ? String(req.body.code) : undefined, req.ip)
    reply.setCookie(SESSION_COOKIE, token, {
      path: '/',
      httpOnly: true,
      sameSite: 'strict',
      secure: SECURE_COOKIES,
      maxAge: 7 * 86400,
    })
    await queryMany('INSERT INTO audit_log(user_id, action, ip) SELECT id, $2, $3 FROM users WHERE email = $1', [
      email.toLowerCase(),
      'connexion',
      req.ip,
    ])
    return { ok: true }
  })
}

export async function authRoutes(app: FastifyInstance) {
  app.post('/api/logout', async (req, reply) => {
    await queryMany('DELETE FROM sessions WHERE token_hash = $1', [sha256(req.cookies[SESSION_COOKIE] ?? '')])
    reply.clearCookie(SESSION_COOKIE, { path: '/', secure: SECURE_COOKIES })
    return { ok: true }
  })
}
