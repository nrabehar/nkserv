import { config } from '../../core/config.ts'
import { sha256 } from '../../core/crypto.ts'
import { queryOne } from '../../core/database.ts'

export const SECURE_COOKIES = config.publicUrl.startsWith('https://')

export const SESSION_COOKIE = SECURE_COOKIES ? '__Host-nkserv' : 'nkserv'

export const USER_COLUMNS = 'u.*, p.limits, p.billed, p.name AS plan_name'

export const findSessionUser = (token: string) =>
  queryOne(
    `UPDATE sessions s SET last_seen = now() FROM users u JOIN plans p ON p.id = u.plan_id
  WHERE s.token_hash = $1 AND s.user_id = u.id AND s.expires_at > now() AND s.last_seen > now() - interval '24 hours' RETURNING ${USER_COLUMNS}`,
    [sha256(token)],
  )
