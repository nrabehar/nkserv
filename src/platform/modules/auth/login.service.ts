import type { FastifyReply } from 'fastify'
import { decrypt, randomToken, sha256 } from '../../core/crypto.ts'
import { queryMany, queryOne } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { hashPassword, isForeignHash, verifyPassword } from './password.ts'
import { isSecure, sessionCookie } from './session.ts'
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

export async function login(address: string, password: string, code: string | undefined, origin: Origin): Promise<string> {
  const { ip } = origin
  // Une seule écriture par adresse : changer la casse ne contourne pas la limite.
  const email = address.trim().toLowerCase()
  throttle(`ip:${ip}`, 30)
  throttle(`mail:${email}`, 10)
  const user = await queryOne('SELECT * FROM users WHERE email = $1', [email])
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
  if (isForeignHash(user.password_hash))
    await queryMany('UPDATE users SET password_hash = $2 WHERE id = $1', [user.id, await hashPassword(password)])
  attempts.delete(`mail:${email}`)
  return createSession(user.id, origin)
}

export type Origin = { ip: string; userAgent?: string }

export async function createSession(userId: string, origin: Origin): Promise<string> {
  const token = randomToken()
  await queryMany(
    "INSERT INTO sessions(token_hash, user_id, expires_at, ip, user_agent) VALUES ($1,$2, now() + interval '7 days', $3, $4)",
    [sha256(token), userId, origin.ip, origin.userAgent?.slice(0, 300) ?? null],
  )
  return token
}

export const setSessionCookie = (reply: FastifyReply, token: string) =>
  reply.setCookie(sessionCookie(reply.request), token, {
    path: '/',
    httpOnly: true,
    sameSite: 'strict',
    secure: isSecure(reply.request),
    maxAge: 7 * 86400,
  })
