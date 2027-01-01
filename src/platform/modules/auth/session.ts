import type { FastifyRequest } from 'fastify'
import { sha256 } from '../../core/crypto.ts'
import { queryOne, type Row } from '../../core/database.ts'

// Le même serveur répond en http par son adresse IP et en https par son domaine : le cookie suit la requête.
export const isSecure = (req: FastifyRequest) => req.protocol === 'https'
export const sessionCookie = (req: FastifyRequest) => (isSecure(req) ? '__Host-nkserv' : 'nkserv')
export const readSession = (req: FastifyRequest): string | undefined => req.cookies[sessionCookie(req)]

export const USER_COLUMNS = 'u.*, p.limits, p.name AS plan_name, p.price::float AS plan_price'

/**
 * Le compte sur lequel agit cette session : le sien, ou celui qu'un administrateur gère. `actor_id` et `actor_email`
 * désignent alors cet administrateur, qui perd ses droits d'administration tant qu'il n'est pas revenu sur son compte.
 */
export async function findSessionUser(token: string): Promise<Row | undefined> {
  const user = await queryOne(
    `UPDATE sessions s SET last_seen = now() FROM users o, users u JOIN plans p ON p.id = u.plan_id
     WHERE s.token_hash = $1 AND o.id = s.user_id AND s.expires_at > now() AND s.last_seen > now() - interval '24 hours'
       AND u.id = coalesce(
         (SELECT t.id FROM users t WHERE t.id = s.acting_as AND t.deleted_at IS NULL AND o.role = 'admin' AND o.status = 'active'),
         s.user_id)
     RETURNING ${USER_COLUMNS}, CASE WHEN u.id <> o.id THEN o.id END AS actor_id, CASE WHEN u.id <> o.id THEN o.email END AS actor_email`,
    [sha256(token)],
  )
  return user?.actor_id ? { ...user, role: 'user' } : user
}
