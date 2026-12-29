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
  registries: 'Registre',
  cron_tasks: 'Tâche',
  git_connections: 'Connexion',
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

export type Access = 'owner' | 'developer' | 'viewer'
const RANK: Record<Access, number> = { viewer: 1, developer: 2, owner: 3 }

const SHARED = {
  services: 'SELECT s.*, s.project_id AS shared_project FROM services s',
  deployments: 'SELECT d.*, s.project_id AS shared_project FROM deployments d JOIN services s ON s.id = d.service_id',
  cron_tasks: 'SELECT t.*, s.project_id AS shared_project FROM cron_tasks t JOIN services s ON s.id = t.service_id',
  backups: 'SELECT b.*, s.project_id AS shared_project FROM backups b JOIN services s ON s.id = b.service_id',
} as const

/**
 * Pour les seules routes ouvertes aux membres d'un projet. Partout ailleurs, `findOwned` reste la règle.
 * La ligne porte le rôle obtenu dans `access`.
 */
export async function findShared(
  table: keyof typeof SHARED,
  id: string,
  userId: string,
  needed: Exclude<Access, 'owner'>,
): Promise<Row> {
  const row = UUID.test(id)
    ? await queryOne(
        `SELECT x.*, CASE WHEN x.user_id = $2 THEN 'owner' ELSE m.role END AS access FROM (${SHARED[table]}) x
         LEFT JOIN project_members m ON m.project_id = x.shared_project AND m.user_id = $2
         WHERE x.id = $1 AND (x.user_id = $2 OR m.user_id IS NOT NULL)`,
        [id, userId],
      )
    : undefined
  if (!row) throw new HttpError(404, `${OWNED_TABLES[table]} introuvable`)
  if (RANK[row.access as Access] < RANK[needed]) throw new HttpError(403, 'Votre rôle dans ce projet ne permet pas cette action')
  return row
}
