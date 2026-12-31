import cookie from '@fastify/cookie'
import staticFiles from '@fastify/static'
import websocket from '@fastify/websocket'
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { config } from './core/config.ts'
import { HttpError } from './core/errors.ts'
import { addressPending, savedAddress } from './modules/settings/address.service.ts'
import { isDirectAccess } from './modules/settings/direct-access.ts'
import { registerRoutes } from './routes.ts'

const WEB_ROOT = fileURLToPath(new URL('../../web/dist', import.meta.url))
const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
  'content-security-policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self' " +
    new URL(config.github.url).origin,
}

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({ bodyLimit: 256 * 1024, trustProxy: config.trustProxy, logger: false })
  await app.register(cookie)
  await app.register(websocket, { options: { maxPayload: 8 * 1024 * 1024 } })
  // Accès par adresse IP fermé : seul le domaine sert l'interface. Agents et proxy gardent leurs chemins.
  app.addHook('onRequest', async (req) => {
    const address = savedAddress()
    const origin = { url: req.url, host: req.headers.host, remote: req.socket.remoteAddress }
    if (address?.closeDirect && !addressPending() && isDirectAccess(origin, address.domain))
      throw new HttpError(403, `Ouvrez https://${address.domain}`)
  })
  app.addHook('onSend', async (_req, reply) => {
    reply.headers(SECURITY_HEADERS)
  })

  app.setErrorHandler((error: FastifyError | HttpError, req, reply) => {
    const status = statusOf(error)
    if (status === 500) console.error(req.method, req.url.split('?')[0], error)
    // Le détail d'une erreur interne reste dans le journal du serveur.
    if (!reply.raw.headersSent) reply.code(status).send({ error: status === 500 ? 'Erreur interne' : error.message })
  })

  await registerRoutes(app)
  await serveWeb(app)
  return app
}

function statusOf(error: FastifyError | HttpError): number {
  if (error instanceof HttpError) return error.status
  const status = error.statusCode ?? 500
  return status >= 400 && status < 500 ? status : 500
}

async function serveWeb(app: FastifyInstance) {
  const built = existsSync(WEB_ROOT)
  if (built)
    await app.register(staticFiles, {
      root: WEB_ROOT,
      preCompressed: true,
      cacheControl: false,
      // Les fichiers d'« assets » portent leur empreinte dans leur nom : ils ne changent jamais.
      setHeaders: (reply, path) =>
        reply.header('cache-control', path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'),
    })
  app.setNotFoundHandler((req, reply) => {
    const isPage = req.method === 'GET' && !/^\/(api|hooks|internal|assets)\//.test(req.url)
    return built && isPage ? reply.sendFile('index.html') : reply.code(404).send({ error: 'Introuvable' })
  })
}
