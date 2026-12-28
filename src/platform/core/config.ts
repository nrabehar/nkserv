const need = (name: string): string => {
  const value = process.env[name]
  if (!value) throw new Error(`Variable ${name} manquante : lancer « npm run setup »`)
  return value
}

const key = need('NKSERV_MASTER_KEY')

if (!/^[0-9a-f]{64}$/.test(key)) throw new Error('NKSERV_MASTER_KEY doit contenir 64 caractères hexadécimaux')

export const config = {
  databaseUrl: need('DATABASE_URL'),
  masterKey: Buffer.from(key, 'hex'),
  proxyToken: need('NKSERV_PROXY_TOKEN'),
  host: process.env.NKSERV_HOST ?? '127.0.0.1',
  port: Number(process.env.NKSERV_PORT ?? 4000),
  publicUrl: need('NKSERV_PUBLIC_URL').replace(/\/$/, ''),
  appsDomain: need('NKSERV_APPS_DOMAIN'),
  proxyPort: Number(process.env.NKSERV_PROXY_PORT ?? 80),
  acme: process.env.NKSERV_ACME === '1',
  trustProxy: process.env.NKSERV_TRUST_PROXY === '1',
  globalBuilds: Number(process.env.NKSERV_GLOBAL_BUILDS ?? 2),
  /** Dépôts sur réseau privé : réservé aux tests locaux. */
  allowPrivateGit: process.env.NKSERV_ALLOW_PRIVATE_GIT === '1',
}
