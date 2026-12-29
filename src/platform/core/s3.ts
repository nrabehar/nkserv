// Adresses signées (AWS Signature V4) pour un stockage compatible S3 : la clé secrète ne quitte pas la plateforme.
import { createHash, createHmac } from 'node:crypto'

export type S3Target = { endpoint: string; bucket: string; region: string; accessKey: string; secretKey: string }

const hmac = (key: string | Buffer, value: string) => createHmac('sha256', key).update(value).digest()
const encode = (value: string) =>
  encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)

export function presign(
  url: URL,
  method: string,
  keys: Pick<S3Target, 'region' | 'accessKey' | 'secretKey'>,
  expiresSec: number,
  now = new Date(),
): string {
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, '')
  const scope = `${stamp.slice(0, 8)}/${keys.region}/s3/aws4_request`
  const query = Object.entries({
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${keys.accessKey}/${scope}`,
    'X-Amz-Date': stamp,
    'X-Amz-Expires': String(expiresSec),
    'X-Amz-SignedHeaders': 'host',
  })
    .map(([name, value]) => `${name}=${encode(value)}`)
    .join('&')
  const request = [method, url.pathname, query, `host:${url.host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n')
  const text = ['AWS4-HMAC-SHA256', stamp, scope, createHash('sha256').update(request).digest('hex')].join('\n')
  const key = [stamp.slice(0, 8), keys.region, 's3', 'aws4_request'].reduce<string | Buffer>(hmac, `AWS4${keys.secretKey}`)
  return `${url.origin}${url.pathname}?${query}&X-Amz-Signature=${hmac(key, text).toString('hex')}`
}

/** Le compartiment dans le chemin : accepté par AWS, Cloudflare R2, MinIO et les autres. */
export const objectUrl = (target: S3Target, key: string) =>
  new URL(`${target.endpoint.replace(/\/+$/, '')}/${encode(target.bucket)}/${key.split('/').map(encode).join('/')}`)
