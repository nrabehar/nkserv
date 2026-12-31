import { resolve4, resolve6, resolveTxt } from 'node:dns/promises'
import { safeEqual } from '../../core/crypto.ts'
import { queryMany, queryOne, type Row, transaction } from '../../core/database.ts'
import { notify } from '../notifications/notifications.service.ts'
import { appsDomainOf } from '../servers/apps-domain.ts'

const none = () => [] as string[]
const addressesOf = async (hostname: string) =>
  (await Promise.all([resolve4(hostname).catch(none), resolve6(hostname).catch(none)])).flat()

export async function isProved(domain: Row): Promise<boolean> {
  const records = await resolveTxt(`_nkserv.${domain.hostname}`).catch(() => [] as string[][])
  return records.some((record) => safeEqual(record.join(''), domain.token))
}

/** Où le domaine doit mener, et où il mène aujourd'hui. */
export async function dnsState(domain: Row) {
  const server = (await queryOne(
    'SELECT v.name FROM servers v JOIN projects p ON p.server_id = v.id JOIN services s ON s.project_id = p.id WHERE s.id = $1',
    [domain.service_id],
  ))!
  // Tout nom sous le domaine des applications mène au proxy du serveur.
  const [expected, current, proved] = await Promise.all([
    addressesOf(`essai-nkserv.${appsDomainOf(server.name)}`),
    addressesOf(domain.hostname),
    isProved(domain),
  ])
  const taken = !domain.verified && !!(await heldByAnother(domain))
  return { expected, current, points: current.some((address) => expected.includes(address)), proved, taken }
}

export const heldByAnother = (domain: Row) =>
  queryOne('SELECT 1 FROM domains WHERE hostname = $1 AND user_id <> $2 AND verified', [domain.hostname, domain.user_id])

/** La preuve la plus récente l'emporte sur un ancien propriétaire, et vaut pour tous les chemins. */
export const markVerified = (domain: Row) =>
  transaction(async (db) => {
    await db.query('UPDATE domains SET verified = false WHERE hostname = $1 AND user_id <> $2', [domain.hostname, domain.user_id])
    await db.query('UPDATE domains SET verified = true WHERE hostname = $1 AND user_id = $2', [domain.hostname, domain.user_id])
  })

/**
 * Relit les domaines en attente : personne n'a besoin de revenir cliquer.
 * Un domaine tenu par un autre compte ne change de mains que sur demande : un ancien enregistrement oublié le reprendrait.
 */
export async function verifyPendingDomains(prove = isProved): Promise<void> {
  const waiting = await queryMany(
    "SELECT DISTINCT ON (hostname, user_id) * FROM domains WHERE NOT verified AND NOT platform AND created_at > now() - interval '7 days' ORDER BY hostname, user_id LIMIT 100",
  )
  for (const domain of waiting) {
    if ((await heldByAnother(domain)) || !(await prove(domain))) continue
    await markVerified(domain)
    await notify(domain.user_id, `domaine:${domain.id}`, `${domain.hostname} est vérifié et mène à votre service`)
  }
}
