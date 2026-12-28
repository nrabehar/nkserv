import { type Db, pool, queryOne, type Row } from './database.ts'
import { HttpError } from './errors.ts'

export const OWNED_TABLES = {
  projects: 'Projet',
  services: 'Service',
  deployments: 'Déploiement',
  domains: 'Domaine',
  volumes: 'Volume',
  backups: 'Sauvegarde',
  api_tokens: 'Jeton',
} as const

export const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

/** Seul point d'entrée pour lire une ressource par identifiant : le propriétaire est toujours vérifié. */
export async function findOwned(table: keyof typeof OWNED_TABLES, id: string, userId: string, db: Db = pool): Promise<Row> {
  const row = UUID.test(id)
    ? await queryOne(`SELECT * FROM ${table} WHERE id = $1 AND user_id = $2`, [id, userId], db)
    : undefined
  if (!row) throw new HttpError(404, `${OWNED_TABLES[table]} introuvable`)
  return row
}
