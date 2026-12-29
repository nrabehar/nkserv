// Rappels avant la fin, arrêt après le délai, reprise dès que l'abonnement est à jour.
import { queryMany } from '../../core/database.ts'
import { notify } from '../notifications/notifications.service.ts'
import { EXPIRED, subscriptionState } from './subscription.ts'

const day = (date: Date) => date.toLocaleDateString('fr-FR')

/** Sans argument, tous les comptes ; sinon celui qui vient de changer, sans attendre le prochain passage. */
export async function enforceSubscriptions(userId?: string) {
  for (const user of await queryMany(
    'SELECT id, status, suspend_reason, paid_until FROM users WHERE deleted_at IS NULL AND ($1::uuid IS NULL OR id = $1)',
    [userId ?? null],
  )) {
    const end = user.paid_until as Date | null
    const state = subscriptionState(end)
    if (end && state === 'active') {
      const left = (end.getTime() - Date.now()) / 86_400_000
      const step = left <= 1 ? 1 : left <= 7 ? 7 : null
      if (step) await notify(user.id, `abonnement:${step}:${day(end)}`, `Votre abonnement se termine le ${day(end)}.`)
    }
    if (end && state === 'grace')
      await notify(
        user.id,
        `abonnement:fini:${day(end)}`,
        `Votre abonnement est terminé depuis le ${day(end)}. Renouvelez-le pour garder vos applications en marche.`,
      )
    if (state === 'expired' && user.status === 'active') {
      await queryMany("UPDATE users SET status = 'suspended', suspend_reason = $2 WHERE id = $1", [user.id, EXPIRED])
      await notify(
        user.id,
        `suspension:${Date.now()}`,
        `${EXPIRED} : vos applications sont arrêtées. Vos données sont conservées.`,
      )
    } else if (state !== 'expired' && user.status === 'suspended' && user.suspend_reason === EXPIRED)
      await queryMany("UPDATE users SET status = 'active', suspend_reason = NULL WHERE id = $1", [user.id])
  }
}
