import { config } from '../../core/config.ts'

export const appUrl = (hostname: string) =>
  `${config.acme ? 'https' : 'http'}://${hostname}${[80, 443].includes(config.proxyPort) ? '' : ':' + config.proxyPort}`
