// Rendre l'accès à un compte : nouveau mot de passe, ou retrait de la double authentification.
import { type Db, queryOne, transaction } from '../../core/database.ts'
import { attempts } from './login.service.ts'
import { hashPassword } from './password.ts'

export type AccessReset = { password?: string; disableTotp?: boolean }

/** Ferme aussi les sessions et révoque les jetons : celui qui avait pris le compte le perd. */
export async function resetAccess(userId: string, { password, disableTotp }: AccessReset): Promise<boolean> {
  const hash = password ? await hashPassword(password) : null
  const email = await transaction(async (db: Db) => {
    const user = await queryOne(
      `UPDATE users SET
         password_hash = coalesce($2, password_hash),
         totp_enabled = totp_enabled AND NOT $3,
         totp_secret_enc = CASE WHEN $3 THEN NULL ELSE totp_secret_enc END
       WHERE id = $1 RETURNING email`,
      [userId, hash, !!disableTotp],
      db,
    )
    if (user) for (const table of ['sessions', 'api_tokens']) await db.query(`DELETE FROM ${table} WHERE user_id = $1`, [userId])
    return user?.email as string | undefined
  })
  // La personne peut se reconnecter tout de suite, même après des essais ratés.
  if (email) attempts.delete(`mail:${email}`)
  return !!email
}
