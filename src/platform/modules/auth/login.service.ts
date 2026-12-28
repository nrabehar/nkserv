import { decrypt, randomToken, sha256 } from '../../core/crypto.ts'
import { queryMany, queryOne } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { hashPassword, verifyPassword } from './password.ts'
import { checkTotp } from './totp.ts'

export const attempts = new Map<string, { n: number; until: number }>()

export function throttle(key: string, max: number) {
  const now = Date.now()
  const attempt = attempts.get(key)
  if (attempt && attempt.until > now && attempt.n >= max)
    throw new HttpError(429, 'Trop de tentatives, réessayer dans quelques minutes')
  attempts.set(
    key,
    attempt && attempt.until > now ? { n: attempt.n + 1, until: attempt.until } : { n: 1, until: now + 15 * 60_000 },
  )
  if (attempts.size > 10_000) for (const [attemptKey, value] of attempts) if (value.until < now) attempts.delete(attemptKey)
}

export const DUMMY_HASH = await hashPassword(randomToken())

export async function login(email: string, password: string, code: string | undefined, ip: string): Promise<string> {
  throttle(`ip:${ip}`, 30)
  throttle(`mail:${email}`, 10)
  const user = await queryOne('SELECT * FROM users WHERE email = $1', [email.toLowerCase()])
  // Même durée que l'adresse existe ou non.
  if (!(await verifyPassword(password, user?.password_hash ?? DUMMY_HASH)) || !user)
    throw new HttpError(401, 'Adresse ou mot de passe incorrect')
  if (user.totp_enabled) {
    if (!code) throw new HttpError(401, 'code_requis')
    const step = checkTotp(decrypt(user.totp_secret_enc), code, user.totp_last_step)
    if (
      step === null ||
      !(await queryOne('UPDATE users SET totp_last_step = $2 WHERE id = $1 AND totp_last_step < $2 RETURNING id', [
        user.id,
        step,
      ]))
    )
      throw new HttpError(401, 'Code à usage unique incorrect')
  }
  attempts.delete(`mail:${email}`)
  const token = randomToken()
  await queryMany("INSERT INTO sessions(token_hash, user_id, expires_at) VALUES ($1,$2, now() + interval '7 days')", [
    sha256(token),
    user.id,
  ])
  return token
}
