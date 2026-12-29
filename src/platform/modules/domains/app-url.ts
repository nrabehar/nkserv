import { config } from '../../core/config.ts'

export const appUrl = (hostname: string, path = '/', https = true) =>
  `${config.acme && https ? 'https' : 'http'}://${hostname}${[80, 443].includes(config.proxyPort) ? '' : ':' + config.proxyPort}${path === '/' ? '' : path}`
