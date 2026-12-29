import type { FastifyRequest } from 'fastify'
import { sha256 } from '../../core/crypto.ts'
import { queryOne } from '../../core/database.ts'

// Le même serveur répond en http par son adresse IP et en https par son domaine : le cookie suit la requête.
export const isSecure = (req: FastifyRequest) => req.protocol === 'https'
export const sessionCookie = (req: FastifyRequest) => (isSecure(req) ? '__Host-nkserv' : 'nkserv')
export const readSession = (req: FastifyRequest): string | undefined => req.cookies[sessionCookie(req)]

export const USER_COLUMNS = 'u.*, p.limits, p.name AS plan_name, p.price::float AS plan_price'

export const findSessionUser = (token: string) =>
  queryOne(
    `UPDATE sessions s SET last_seen = now() FROM users u JOIN plans p ON p.id = u.plan_id
  WHERE s.token_hash = $1 AND s.user_id = u.id AND s.expires_at > now() AND s.last_seen > now() - interval '24 hours' RETURNING ${USER_COLUMNS}`,
    [sha256(token)],
  )
