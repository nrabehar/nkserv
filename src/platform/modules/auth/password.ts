import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { compare } from 'bcryptjs'

export const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize('NFKC'), salt, 32, { N: 2 ** 16, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }, (e, k) =>
      e ? reject(e) : resolve(k),
    ),
  )

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  return `scrypt.${salt.toString('base64')}.${(await derive(password, salt)).toString('base64')}`
}

/** Empreinte venue de Dokploy : acceptée telle quelle, puis refaite à la première connexion. */
export const isForeignHash = (stored: string) => stored.startsWith('$2')

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (isForeignHash(stored)) return compare(password, stored)
  const [, salt, hash] = stored.split('.')
  return timingSafeEqual(await derive(password, Buffer.from(salt!, 'base64')), Buffer.from(hash!, 'base64'))
}
