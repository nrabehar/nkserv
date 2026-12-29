// Projet, puis environnement, puis service. Chaque environnement a son réseau et ses variables.
import { type Db, pool, queryMany, queryOne, type Row } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { UUID_TEXT } from '../../core/validation.ts'

export const PRODUCTION = 'production'
export const MAX_ENVIRONMENTS = 10

/** Un projet ne va pas sans son environnement de production, qui porte le même identifiant. */
export async function insertProject(db: Db, userId: string, serverId: string, name: string, envEnc: string | null = null) {
  const project = await queryOne(
    'INSERT INTO projects(user_id, server_id, name, env_enc) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id, name',
    [userId, serverId, name, envEnc],
    db,
  )
  if (project)
    await db.query('INSERT INTO environments(id, project_id, name, is_default) VALUES ($1,$1,$2,true)', [project.id, PRODUCTION])
  return project
}

/** L'environnement d'un projet déjà contrôlé. Sans identifiant : la production. */
export async function environmentOf(projectId: string, id?: unknown, db: Db = pool): Promise<Row> {
  const wanted = id === undefined || id === '' ? projectId : String(id)
  const row = UUID_TEXT.test(wanted)
    ? await queryOne('SELECT * FROM environments WHERE id = $1 AND project_id = $2', [wanted, projectId], db)
    : undefined
  if (!row) throw new HttpError(404, 'Environnement introuvable')
  return row
}

export const environmentsOf = (projectIds: string[]) =>
  queryMany(
    'SELECT id, project_id, name, is_default AS "isDefault" FROM environments WHERE project_id = ANY($1) ORDER BY NOT is_default, created_at',
    [projectIds],
  )

/** Un environnement d'un projet que la personne possède, avec le serveur du projet. */
export async function findOwnedEnvironment(id: string, userId: string): Promise<Row> {
  const row = UUID_TEXT.test(id)
    ? await queryOne(
        'SELECT e.*, p.server_id FROM environments e JOIN projects p ON p.id = e.project_id WHERE e.id = $1 AND p.user_id = $2',
        [id, userId],
      )
    : undefined
  if (!row) throw new HttpError(404, 'Environnement introuvable')
  return row
}
