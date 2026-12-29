import { dockerApi, ignoreMissing, withQuery } from '../docker/client.ts'

export const PROXY_CONTAINER = 'nkserv-traefik'
const EDGE_NETWORK = 'nkserv-edge'

export async function ensureProxy(options: {
  endpoint: string
  token: string
  port: number
  publicBind: boolean
  acmeEmail?: string
}): Promise<void> {
  await dockerApi('POST', '/networks/create', { Name: EDGE_NETWORK, Driver: 'bridge' }).catch((error) => {
    if (error.status !== 409) throw error
  })
  await dockerApi('DELETE', `/containers/${PROXY_CONTAINER}?force=1`).catch(ignoreMissing)
  const bind = options.publicBind ? '' : '127.0.0.1'
  await dockerApi('POST', `/containers/create?name=${PROXY_CONTAINER}`, {
    Image: 'traefik:v3',
    Labels: { 'nkserv.system': '1' },
    Cmd: [
      '--entrypoints.web.address=:80',
      '--entrypoints.websecure.address=:443',
      `--providers.http.endpoint=${options.endpoint}`,
      '--providers.http.pollInterval=2s',
      `--providers.http.headers.X-Nkserv-Proxy=${options.token}`,
      '--global.checknewversion=false',
      '--global.sendanonymoususage=false',
      '--log.level=WARN',
      // Lu par la page Requêtes.
      '--accesslog=true',
      '--accesslog.format=json',
      ...(options.acmeEmail
        ? [
            `--certificatesresolvers.le.acme.email=${options.acmeEmail}`,
            '--certificatesresolvers.le.acme.storage=/acme/acme.json',
            '--certificatesresolvers.le.acme.httpchallenge.entrypoint=web',
          ]
        : []),
    ],
    // La passerelle reste celle du réseau public : sinon les réponses partiraient par le réseau d'un projet.
    NetworkingConfig: { EndpointsConfig: { [EDGE_NETWORK]: { GwPriority: 100 } } },
    ExposedPorts: { '80/tcp': {}, '443/tcp': {} },
    HostConfig: {
      NetworkMode: EDGE_NETWORK,
      RestartPolicy: { Name: 'unless-stopped' },
      Memory: 256 << 20,
      ExtraHosts: ['host.docker.internal:host-gateway'],
      Binds: ['nkserv-acme:/acme'],
      CapDrop: ['ALL'],
      CapAdd: ['NET_BIND_SERVICE'],
      SecurityOpt: ['no-new-privileges'],
      LogConfig: { Type: 'local', Config: { 'max-size': '10m', 'max-file': '3' } },
      PortBindings: {
        '80/tcp': [{ HostIp: bind, HostPort: String(options.port) }],
        ...(options.acmeEmail ? { '443/tcp': [{ HostIp: bind, HostPort: '443' }] } : {}),
      },
    },
  })
  // Rejoindre les réseaux des projets déjà en service avant de reprendre le trafic.
  for (const network of await dockerApi<any[]>('GET', withQuery('/networks', { filters: { label: ['nkserv.project'] } })))
    await attachProxy(network.Name)
  await dockerApi('POST', `/containers/${PROXY_CONTAINER}/start`)
}

/**
 * Docker Desktop perd parfois le port publié quand un réseau est retiré d'un conteneur en marche :
 * plus aucun site ne répond. Un redémarrage le rétablit. Sous Linux, rien à faire.
 */
export async function repairProxyPort(): Promise<void> {
  if (process.platform !== 'linux') await dockerApi('POST', `/containers/${PROXY_CONTAINER}/restart?t=2`)
}

export const attachProxy = (network: string) =>
  dockerApi('POST', `/networks/${network}/connect`, { Container: PROXY_CONTAINER }).catch((error) => {
    if (!/already (exists|attached)/i.test(error.message)) throw error
  })
