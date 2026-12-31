import { decrypt } from '../../core/crypto.ts'
import { queryOne, type Row } from '../../core/database.ts'
import { findOwned } from '../../core/ownership.ts'
import { badRequest } from '../../core/validation.ts'
import { type Connection, repositoryPath } from './forge.ts'
import { installationToken, readOwnApp } from './github-app.service.ts'

export async function ownConnection(id: string, userId: string): Promise<Connection & { row: Row }> {
  const row = await findOwned('git_connections', id, userId)
  const token = row.installation_id
    ? await installationToken(row.installation_id, undefined, readOwnApp(row.app_enc))
    : decrypt(row.token_enc)
  return { row, provider: row.provider, baseUrl: row.base_url, token, app: !!row.installation_id }
}

/** Le jeton d'une connexion n'est donné qu'aux dépôts du même serveur. */
export function tokenFor(connection: Connection, repositoryUrl: string): string {
  if (new URL(repositoryUrl).host !== new URL(connection.baseUrl).host) badRequest('Ce dépôt n’appartient pas à cette connexion')
  return connection.token
}

/** Le jeton avec lequel cloner le dépôt d'un service au moment du déploiement. */
export async function repositoryToken(service: Row): Promise<string | undefined> {
  // Un service passé à une image toute faite n'a plus rien à cloner, même s'il garde sa connexion.
  if (service.kind === 'image') return undefined
  if (!service.git_connection_id) return service.git_token_enc ? decrypt(service.git_token_enc) : undefined
  const connection = await queryOne('SELECT base_url, login, installation_id, app_enc FROM git_connections WHERE id = $1', [
    service.git_connection_id,
  ])
  if (!connection?.installation_id) return undefined
  // L'adresse a pu changer depuis : le jeton ne part que vers un dépôt du compte connecté.
  const url = new URL(service.config.url)
  const path = repositoryPath(service.config.url)
  const owned =
    url.host === new URL(connection.base_url).host && path.split('/')[0]!.toLowerCase() === connection.login.toLowerCase()
  return owned ? installationToken(connection.installation_id, path, readOwnApp(connection.app_enc)) : undefined
}
