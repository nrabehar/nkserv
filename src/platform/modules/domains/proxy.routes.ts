import type { FastifyInstance } from 'fastify'
import { config } from '../../core/config.ts'
import { safeEqual } from '../../core/crypto.ts'
import { queryMany } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { buildProxyConfig } from './proxy-config.ts'

export async function proxyRoutes(app: FastifyInstance) {
  // Configuration du proxy : uniquement des domaines vérifiés, d'applications en service.
  app.get('/internal/traefik', async (req) => {
    if (!safeEqual(String(req.headers['x-nkserv-proxy'] ?? ''), config.proxyToken)) throw new HttpError(404, 'Introuvable')
    return buildProxyConfig(
      await queryMany(`SELECT dm.id, dm.hostname, s.id AS service_id, d.id AS deployment, d.snapshot->'web' AS web FROM domains dm JOIN services s ON s.id = dm.service_id JOIN users u ON u.id = s.user_id JOIN deployments d ON d.id = s.current_deployment
      WHERE dm.verified AND s.desired = 'running' AND u.status = 'active' AND d.snapshot->'web' <> 'null'::jsonb`),
    )
  })
}
