import { createHmac } from 'node:crypto'
import { safeEqual } from '../../core/crypto.ts'

type Headers = Record<string, string | string[] | undefined>
export type Hook = { provider: string; delivery: string; event: string }

const readHeader = (headers: Headers, name: string) => {
  const value = headers[name]
  return typeof value === 'string' ? value : undefined
}

/** Vérifie la signature sur le corps brut. GitHub, Gitea et GitLab (jeton signé ou secret simple). */
export function verifyHook(headers: Headers, raw: Buffer, secret: string, now = Date.now()): Hook | null {
  const hmac = (data: Buffer | string, enc: 'hex' | 'base64', key: string | Buffer = secret) =>
    createHmac('sha256', key).update(data).digest(enc)
  const signature = readHeader(headers, 'x-hub-signature-256')
  const gitea = readHeader(headers, 'x-gitea-signature')
  if (gitea)
    return safeEqual(gitea, hmac(raw, 'hex'))
      ? {
          provider: 'gitea',
          delivery: readHeader(headers, 'x-gitea-delivery') ?? '',
          event: readHeader(headers, 'x-gitea-event') ?? '',
        }
      : null
  if (signature)
    return safeEqual(signature, 'sha256=' + hmac(raw, 'hex'))
      ? {
          provider: 'github',
          delivery: readHeader(headers, 'x-github-delivery') ?? '',
          event: readHeader(headers, 'x-github-event') ?? '',
        }
      : null
  const event = readHeader(headers, 'x-gitlab-event') === 'Push Hook' ? 'push' : (readHeader(headers, 'x-gitlab-event') ?? '')
  const sig = readHeader(headers, 'webhook-signature')
  const id = readHeader(headers, 'webhook-id')
  const timestamp = readHeader(headers, 'webhook-timestamp')
  if (sig && id && timestamp) {
    if (!(Math.abs(now / 1000 - Number(timestamp)) < 300)) return null
    const key = secret.startsWith('whsec_') ? Buffer.from(secret.slice(6), 'base64') : secret
    const want = 'v1,' + hmac(Buffer.concat([Buffer.from(`${id}.${timestamp}.`), raw]), 'base64', key)
    return sig.split(' ').some((s) => safeEqual(s, want)) ? { provider: 'gitlab', delivery: id, event } : null
  }
  const plain = readHeader(headers, 'x-gitlab-token')
  if (plain)
    return safeEqual(plain, secret)
      ? { provider: 'gitlab', delivery: readHeader(headers, 'x-gitlab-event-uuid') ?? '', event }
      : null
  return null
}
