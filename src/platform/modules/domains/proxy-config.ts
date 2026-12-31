import { createHash } from 'node:crypto'
import { config } from '../../core/config.ts'
import { servedInHttps } from './app-url.ts'
import { type Row } from '../../core/database.ts'
import { type Redirect, redirectMiddleware } from './redirects.ts'
import { replicaName } from '../deployments/replicate.ts'

export const SITE_USER = 'acces'

/** Format htpasswd « {SHA} » : suffisant tant que le mot de passe est long (10 caractères au moins). */
const credential = (user: string, password: string) => `${user}:{SHA}${createHash('sha1').update(password).digest('base64')}`

/** L'interface elle-même, sans les chemins réservés à Traefik. */
function publishPlatform(http: any, url: string) {
  // Les proxys des autres serveurs lisent ici leur configuration (jeton exigé) et y renvoient veille et maintenance.
  const forProxies = ['traefik', 'wake', 'maintenance'].map((path) => `PathPrefix(\`/internal/${path}\`)`).join(' || ')
  const rule = `Host(\`${new URL(config.publicUrl).hostname}\`) && (!PathPrefix(\`/internal\`) || ${forProxies})`
  // Sans domaine, l'interface répond à l'adresse IP : aucun certificat n'est possible.
  const secure = config.acme && config.publicUrl.startsWith('https:')
  http.services.platform = { loadBalancer: { servers: [{ url }] } }
  http.routers.platform = {
    rule,
    service: 'platform',
    entryPoints: [secure ? 'websecure' : 'web'],
    ...(secure ? { tls: { certResolver: 'le' } } : {}),
  }
  if (secure) http.routers['platform-http'] = { rule, service: 'platform', entryPoints: ['web'], middlewares: ['https'] }
}

export function buildProxyConfig(rows: Row[], platformUrl?: string) {
  const http: any = { routers: {}, services: {} }
  const certificates: { certFile: string; keyFile: string }[] = []
  for (const row of rows) {
    const unit: string | undefined = row.unit ?? row.web?.unit ?? row.service_name
    const port: number | undefined = row.port ?? row.web?.port
    if (!unit || !port) continue
    // Les routes vers la destination habituelle partagent la même entrée.
    const usual = unit === row.web?.unit && port === row.web?.port
    const target = `s-${usual || !(row.unit || row.port) ? row.service_id : row.id}`
    const path: string = row.path ?? '/'
    const https: boolean = servedInHttps(row.hostname, row.https !== false)
    const replicas = unit === (row.web?.unit ?? unit) ? (row.web?.replicas ?? 1) : 1
    http.services[target] = {
      loadBalancer: {
        servers: Array.from({ length: replicas }, (_, index) => ({
          url: `http://nk-${row.deployment.slice(0, 13)}-${replicaName(unit, index)}:${port}`,
        })),
      },
    }
    // `PathPrefix(/api)` seul prendrait aussi /apiculture.
    const rule = `Host(\`${row.hostname}\`)` + (path === '/' ? '' : ` && (Path(\`${path}\`) || PathPrefix(\`${path}/\`))`)
    const entry = https ? 'websecure' : 'web'
    const router = (service: string, middlewares?: string[]) => {
      http.routers[`d-${row.id}`] = {
        rule,
        service,
        entryPoints: [entry],
        ...(middlewares ? { middlewares } : {}),
        ...(https ? { tls: row.certificate ? {} : { certResolver: 'le' } } : {}),
      }
    }
    if (row.certificate) certificates.push(row.certificate)
    const middleware = (name: string, definition: object) => {
      http.middlewares ??= {}
      http.middlewares[name] = definition
      return [name]
    }
    const guard = row.password ? [`a-${row.service_id}`] : undefined
    if (guard)
      middleware(guard[0]!, { basicAuth: { users: [credential(row.username || SITE_USER, row.password)], removeHeader: true } })
    if (row.maintenance && row.maintenanceUrl) {
      http.services.maintenance = { loadBalancer: { passHostHeader: false, servers: [{ url: row.maintenanceUrl }] } }
      const rewrite = { replacePath: { path: `/internal/maintenance/${row.service_id}` } }
      router('maintenance', middleware(`mt-${row.service_id}`, rewrite))
    } else if (row.asleep && row.maintenanceUrl) {
      // La première visite relance le service : la plateforme répond en attendant.
      const wake = `w-${row.service_id}`
      http.services[wake] = { loadBalancer: { passHostHeader: false, servers: [{ url: row.maintenanceUrl }] } }
      const rewrite = middleware(wake, { replacePath: { path: `/internal/wake/${row.service_id}` } })
      router(wake, [...(guard ?? []), ...rewrite])
    } else if (row.main && row.main !== row.hostname) {
      const redirect = {
        regex: '^(https?)://[^/:]+(:[0-9]+)?/(.*)',
        replacement: `\${1}://${row.main}\${2}/\${3}`,
        permanent: true,
      }
      router(target, middleware(`m-${row.id}`, { redirectRegex: redirect }))
    } else {
      const redirects = ((row.redirects ?? []) as Redirect[]).flatMap((redirect, index) =>
        middleware(`rd-${row.service_id}-${index}`, redirectMiddleware(redirect)),
      )
      const rewrites = [...redirects, ...(guard ?? [])]
      if (row.strip_path && path !== '/') rewrites.push(...middleware(`p-${row.id}`, { stripPrefix: { prefixes: [path] } }))
      if (row.internal_path && row.internal_path !== '/')
        rewrites.push(...middleware(`i-${row.id}`, { addPrefix: { prefix: row.internal_path } }))
      router(target, rewrites.length ? rewrites : undefined)
    }
    if (https)
      http.routers[`r-${row.id}`] = {
        rule,
        service: target,
        entryPoints: ['web'],
        middlewares: ['https'],
      }
  }
  if (platformUrl) publishPlatform(http, platformUrl)
  if (config.acme && (rows.length || platformUrl))
    http.middlewares = { ...http.middlewares, https: { redirectScheme: { scheme: 'https', permanent: true } } }
  if (!Object.keys(http.routers).length) return {}
  return certificates.length ? { http, tls: { certificates } } : { http }
}
