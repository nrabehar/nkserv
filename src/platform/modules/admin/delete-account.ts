// Efface un compte et tout ce qui tourne pour lui. Les données ne sont pas récupérables.
// Les écritures de facturation restent, rattachées à une ligne qui ne désigne plus personne.
import { queryMany, transaction } from '../../core/database.ts'
import { askAgent } from '../servers/agent-hub.ts'
import { destroyService } from '../services/service.removal.ts'

/** Ce qui ne sert qu'au compte, hors services et projets. */
const PERSONAL = ['api_tokens', 'git_connections', 'registries', 'password_links', 'project_members', 'notifications']

export async function deleteAccount(userId: string): Promise<void> {
  // Suspendu d'abord : plus rien ne démarre pendant le retrait, et les sessions sont refusées.
  await queryMany("UPDATE users SET status = 'suspended', suspend_reason = 'Suppression en cours' WHERE id = $1", [userId])
  await queryMany('DELETE FROM sessions WHERE user_id = $1', [userId])
  // Les aperçus partent avec leur service d'origine.
  for (const service of await queryMany('SELECT * FROM services WHERE user_id = $1 AND preview_of IS NULL', [userId]))
    await destroyService(service)
  const environments = await queryMany(
    'SELECT e.id, p.server_id FROM environments e JOIN projects p ON p.id = e.project_id WHERE p.user_id = $1',
    [userId],
  )
  for (const environment of environments) await askAgent(environment.server_id, 'removeNetwork', { networkId: environment.id })
  await transaction(async (db) => {
    for (const table of ['projects', ...PERSONAL]) await db.query(`DELETE FROM ${table} WHERE user_id = $1`, [userId])
    await db.query(
      `UPDATE users SET deleted_at = now(), email = 'supprime-' || id || '@invalid', password_hash = '!', role = 'user',
       suspend_reason = 'Compte supprimé', totp_secret_enc = NULL, totp_enabled = false,
       alert_email = false, alert_webhook_enc = NULL, backup_target_enc = NULL, limit_overrides = '{}' WHERE id = $1`,
      [userId],
    )
  })
}
