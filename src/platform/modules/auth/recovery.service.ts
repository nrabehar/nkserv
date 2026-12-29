// Liens à usage unique pour choisir un mot de passe : invitation ou oubli.
import { config } from '../../core/config.ts'
import { randomToken, sha256 } from '../../core/crypto.ts'
import { queryMany, queryOne } from '../../core/database.ts'
import { badRequest } from '../../core/validation.ts'
import { resetAccess } from './access.service.ts'

/** Un seul lien valable par compte : le dernier demandé. */
export async function createPasswordLink(userId: string, hours: number): Promise<string> {
  const token = randomToken()
  await queryMany('DELETE FROM password_links WHERE user_id = $1', [userId])
  await queryMany(
    'INSERT INTO password_links(token_hash, user_id, expires_at) VALUES ($1,$2, now() + make_interval(hours => $3))',
    [sha256(token), userId, hours],
  )
  // Après le « # » : le jeton n'arrive ni dans les journaux du serveur ni dans un en-tête Referer.
  return `${config.publicUrl}/#/mot-de-passe?jeton=${token}`
}

export async function redeemPasswordLink(token: string, password: string): Promise<string> {
  if (password.length < 12) badRequest('Mot de passe : 12 caractères au moins')
  const link = await queryOne('DELETE FROM password_links WHERE token_hash = $1 AND expires_at > now() RETURNING user_id', [
    sha256(token),
  ])
  if (!link) badRequest('Ce lien a expiré ou a déjà servi')
  await resetAccess(link!.user_id, { password })
  return link!.user_id
}
