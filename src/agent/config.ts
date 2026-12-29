import { readFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { parseAllowList } from './runtime/egress-rules.ts'

const port = process.env.NKSERV_PORT ?? '4000'
const url = process.env.NKSERV_AGENT_URL ?? `ws://127.0.0.1:${port}/agent`
// Sans chiffrement seulement si le trafic reste sur cette machine, par exemple vers l'interface docker0.
const local = ['localhost', ...Object.values(networkInterfaces()).flatMap((list) => list?.map((face) => face.address) ?? [])]
if (!url.startsWith('wss://') && !(url.startsWith('ws://') && local.includes(new URL(url).hostname)))
  throw new Error('Connexion chiffrée (wss://) obligatoire vers une plateforme distante')
const token = process.env.NKSERV_AGENT_TOKEN ?? readFileSync('/etc/nkserv/agent-token', 'utf8').trim()
const remote = url.startsWith('wss://')
// Sur un serveur distant, le proxy se présente avec le jeton du serveur et passe par l'adresse publique.
const proxyToken = process.env.NKSERV_PROXY_TOKEN ?? token
const endpoint = remote ? `https://${new URL(url).host}/internal/traefik` : `http://host.docker.internal:${port}/internal/traefik`

export const agentConfig = {
  url,
  token,
  stateDir: process.env.NKSERV_AGENT_STATE ?? 'data',
  sampleMs: Number(process.env.NKSERV_SAMPLE_MS ?? 1000),
  builderImage: process.env.NKSERV_BUILDER_IMAGE ?? 'moby/buildkit:rootless',
  /** Délai accordé au téléchargement des images de base, à allonger sur un réseau lent. */
  pullTimeoutSec: Number(process.env.NKSERV_PULL_TIMEOUT_SEC ?? 1800),
  /** Taille gardée du cache de construction de chaque utilisateur, en Mo. 0 le désactive. */
  buildCacheMb: Number(process.env.NKSERV_BUILD_CACHE_MB ?? 4096),
  /** Dépôts sur réseau privé : réservé aux tests locaux. */
  allowPrivateGit: process.env.NKSERV_ALLOW_PRIVATE_GIT === '1',
  egress: {
    filter: process.env.NKSERV_EGRESS_FILTER !== '0',
    allow: parseAllowList(process.env.NKSERV_EGRESS_ALLOW),
  },
  proxy: {
    endpoint: process.env.NKSERV_PROXY_ENDPOINT ?? endpoint,
    token: proxyToken,
    port: Number(process.env.NKSERV_PROXY_PORT ?? 80),
    publicBind: process.env.NKSERV_PUBLIC_PROXY === '1',
    acmeEmail: process.env.NKSERV_ACME_EMAIL,
  },
}
