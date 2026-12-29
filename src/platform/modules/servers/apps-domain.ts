import { config } from '../../core/config.ts'

/** Le serveur de la plateforme ; les autres ont leur propre sous-domaine, à faire pointer vers eux. */
export const LOCAL_SERVER = 'local'

export const appsDomainOf = (server: string) => (server === LOCAL_SERVER ? config.appsDomain : `${server}.${config.appsDomain}`)
