import { config } from '../../core/config.ts'
import { type Row } from '../../core/database.ts'

export function buildProxyConfig(rows: Row[]) {
  const http: any = { routers: {}, services: {} }
  for (const row of rows) {
    http.services[`s-${row.service_id}`] = {
      loadBalancer: { servers: [{ url: `http://nk-${row.deployment.slice(0, 13)}-${row.web.unit}:${row.web.port}` }] },
    }
    http.routers[`d-${row.id}`] = {
      rule: `Host(\`${row.hostname}\`)`,
      service: `s-${row.service_id}`,
      entryPoints: [config.acme ? 'websecure' : 'web'],
      ...(config.acme ? { tls: { certResolver: 'le' } } : {}),
    }
    if (config.acme)
      http.routers[`r-${row.id}`] = {
        rule: `Host(\`${row.hostname}\`)`,
        service: `s-${row.service_id}`,
        entryPoints: ['web'],
        middlewares: ['https'],
      }
  }
  if (config.acme && rows.length) http.middlewares = { https: { redirectScheme: { scheme: 'https', permanent: true } } }
  return rows.length ? { http } : {}
}
