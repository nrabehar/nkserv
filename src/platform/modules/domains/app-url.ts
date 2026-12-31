import { config } from '../../core/config.ts'

/** Les noms de sslip.io sont partagés par tout internet : Let's Encrypt leur refuse vite un certificat. */
export const servedInHttps = (hostname: string, https = true) => config.acme && https && !hostname.endsWith('.sslip.io')

export const appUrl = (hostname: string, path = '/', https = true) =>
  `${servedInHttps(hostname, https) ? 'https' : 'http'}://${hostname}${[80, 443].includes(config.proxyPort) ? '' : ':' + config.proxyPort}${path === '/' ? '' : path}`
