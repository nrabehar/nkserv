import type { FastifyInstance } from 'fastify'
import { config } from '../../core/config.ts'
import { decrypt, safeEqual, sha256 } from '../../core/crypto.ts'
import { queryMany, queryOne } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { UUID_TEXT } from '../../core/validation.ts'
import { LOCAL_SERVER } from '../servers/apps-domain.ts'
import { wakeService } from '../services/sleep.service.ts'
import { maintenancePage, WAKING_PAGE } from './pages.ts'
import { buildProxyConfig } from './proxy-config.ts'

export async function proxyRoutes(app: FastifyInstance) {
  app.all('/internal/maintenance/:id', async (req, reply) => {
    const { id } = req.params as { id: string }
    const service = UUID_TEXT.test(id)
      ? await queryOne('SELECT maintenance_title, maintenance_message FROM services WHERE id = $1 AND maintenance', [id])
      : undefined
    return reply
      .code(503)
      .header('retry-after', '600')
      .type('text/html; charset=utf-8')
      .send(maintenancePage(service?.maintenance_title, service?.maintenance_message))
  })
  // Atteinte seulement par Traefik pour un service en veille ; l'identifiant ne permet que de le réveiller.
  app.all('/internal/wake/:id', async (req, reply) => {
    const { id } = req.params as { id: string }
    if (UUID_TEXT.test(id)) await wakeService(id)
    return reply.code(503).header('retry-after', '3').type('text/html; charset=utf-8').send(WAKING_PAGE)
  })
  // Configuration du proxy : uniquement des domaines vérifiés, d'applications en service.
  app.get('/internal/traefik', async (req) => {
    const presented = String(req.headers['x-nkserv-proxy'] ?? '')
    const local = safeEqual(presented, config.proxyToken)
    const server = local
      ? await queryOne('SELECT id FROM servers WHERE name = $1', [LOCAL_SERVER])
      : await queryOne('SELECT id FROM servers WHERE token_hash = $1 AND enabled AND name <> $2', [
          sha256(presented),
          LOCAL_SERVER,
        ])
    if (!server) throw new HttpError(404, 'Introuvable')
    const rows = await queryMany(
      `SELECT s.redirects, s.auth_enc, s.auth_user, s.maintenance, s.asleep, (SELECT m.hostname FROM domains m WHERE m.id = s.main_domain AND m.verified) AS main, dm.id, dm.hostname, dm.unit, dm.port, dm.path, dm.internal_path, dm.strip_path, dm.https, s.name AS service_name, dm.cert_pem, dm.key_enc, s.id AS service_id, d.id AS deployment, d.snapshot->'web' AS web FROM domains dm JOIN services s ON s.id = dm.service_id JOIN users u ON u.id = s.user_id JOIN deployments d ON d.id = s.current_deployment
      WHERE d.server_id = $1 AND dm.verified AND dm.enabled AND s.desired = 'running' AND u.status = 'active' AND (dm.port IS NOT NULL OR d.snapshot->'web' <> 'null'::jsonb)`,
      [server.id],
    )
    // Traefik joint la plateforme par cette adresse : la page de maintenance aussi.
    const maintenanceUrl = local ? `http://${req.headers.host}` : config.publicUrl
    return buildProxyConfig(
      rows.map((row) => ({
        ...row,
        maintenanceUrl,
        username: row.auth_user,
        password: row.auth_enc ? decrypt(row.auth_enc) : undefined,
        // Traefik accepte le contenu PEM à la place d'un chemin.
        certificate: row.cert_pem ? { certFile: row.cert_pem, keyFile: decrypt(row.key_enc) } : undefined,
      })),
      local && config.proxyPlatform ? maintenanceUrl : undefined,
    )
  })
}
