import { posix } from 'node:path'
import { badRequest } from '../../core/validation.ts'

/** Chemin dans le dépôt d'un fichier cité par le fichier Compose. */
export function repositoryFile(composePath: string, from: string): string {
  const path = posix.normalize(posix.join(posix.dirname(composePath), from)).replace(/\/+$/, '')
  return path === '..' || path.startsWith('../') ? badRequest(`Compose : « ${from} » sort du dépôt`) : path
}
