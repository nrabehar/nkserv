import { readFileSync } from 'node:fs'

const port = process.env.NKSERV_PORT ?? '4000'
const url = process.env.NKSERV_AGENT_URL ?? `ws://127.0.0.1:${port}/agent`
if (!url.startsWith('wss://') && !/^ws:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url))
  throw new Error('Connexion chiffrée (wss://) obligatoire vers une plateforme distante')
const proxyToken = process.env.NKSERV_PROXY_TOKEN
if (!proxyToken) throw new Error('Variable NKSERV_PROXY_TOKEN manquante')

export const agentConfig = {
  url,
  token: process.env.NKSERV_AGENT_TOKEN ?? readFileSync('/etc/nkserv/agent-token', 'utf8').trim(),
  sampleMs: Number(process.env.NKSERV_SAMPLE_MS ?? 10_000),
  builderImage: process.env.NKSERV_BUILDER_IMAGE ?? 'moby/buildkit:rootless',
  /** Dépôts sur réseau privé : réservé aux tests locaux. */
  allowPrivateGit: process.env.NKSERV_ALLOW_PRIVATE_GIT === '1',
  proxy: {
    endpoint: process.env.NKSERV_PROXY_ENDPOINT ?? `http://host.docker.internal:${port}/internal/traefik`,
    token: proxyToken,
    port: Number(process.env.NKSERV_PROXY_PORT ?? 80),
    publicBind: process.env.NKSERV_PUBLIC_PROXY === '1',
    acmeEmail: process.env.NKSERV_ACME_EMAIL,
  },
}
