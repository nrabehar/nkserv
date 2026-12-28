import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { config } from './config.ts'

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url')

export const sha256 = (text: string) => createHash('sha256').update(text).digest('hex')

export function safeEqual(left: string, right: string): boolean {
  return timingSafeEqual(createHash('sha256').update(left).digest(), createHash('sha256').update(right).digest())
}

export function encrypt(plain: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', config.masterKey, iv)
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), body.toString('base64')].join('.')
}

export function decrypt(enc: string): string {
  const [version, iv, tag, body] = enc.split('.')
  if (version !== 'v1') throw new Error('format de secret inconnu')
  const decipher = createDecipheriv('aes-256-gcm', config.masterKey, Buffer.from(iv!, 'base64'), { authTagLength: 16 })
  decipher.setAuthTag(Buffer.from(tag!, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(body!, 'base64')), decipher.final()]).toString('utf8')
}
