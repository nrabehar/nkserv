import { createHmac, randomBytes } from 'node:crypto'
import { safeEqual } from '../../core/crypto.ts'

export const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function newTotpSecret(): string {
  return [...randomBytes(32)].map((b) => B32[b & 31]).join('')
}

export function totp(secret: string, step: number): string {
  let bits = ''
  for (const character of secret) bits += B32.indexOf(character).toString(2).padStart(5, '0')
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)))
  const msg = Buffer.alloc(8)
  msg.writeBigUInt64BE(BigInt(step))
  const digest = createHmac('sha1', key).update(msg).digest()
  return String((digest.readUInt32BE(digest[19]! & 15) & 0x7fffffff) % 1e6).padStart(6, '0')
}

/** Renvoie le pas de temps utilisé, à mémoriser pour refuser une réutilisation du code. */
export function checkTotp(secret: string, code: string, lastStep: number, now = Date.now()): number | null {
  const cur = Math.floor(now / 30000)
  for (const step of [cur - 1, cur, cur + 1]) if (step > lastStep && safeEqual(totp(secret, step), code)) return step
  return null
}
