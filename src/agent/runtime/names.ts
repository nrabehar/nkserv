import { join } from 'node:path'

export const networkName = (projectId: string) => `nk-p-${projectId}`

export const volumeName = (id: string) => `nk-v-${id}`

// Sauvegardes PostgreSQL : un fichier par sauvegarde, nommé par identifiant.
export const backupPath = (id: string) => {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error('identifiant invalide')
  return join('data', 'backups', `${id}.dump`)
}
