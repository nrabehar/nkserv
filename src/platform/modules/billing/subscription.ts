// Règles de l'abonnement, sans base de données.

export const GRACE_DAYS = 7
export const DURATIONS = [1, 3, 6, 12]
export const EXPIRED = 'Abonnement expiré'
const DAY = 86_400_000

/** `free` : pas de date de fin. `grace` : fini, mais les applications tournent encore. */
export type State = 'free' | 'active' | 'grace' | 'expired'

export function subscriptionState(paidUntil: Date | null, now = new Date()): State {
  if (!paidUntil) return 'free'
  if (paidUntil > now) return 'active'
  return now.getTime() < paidUntil.getTime() + GRACE_DAYS * DAY ? 'grace' : 'expired'
}

/** Le 31 janvier plus un mois donne le dernier jour de février. */
export function addMonths(date: Date, months: number): Date {
  const out = new Date(date)
  out.setUTCMonth(out.getUTCMonth() + months)
  if (out.getUTCDate() !== date.getUTCDate()) out.setUTCDate(0)
  return out
}

type Period = { samePlan: boolean; paidUntil: Date | null; oldPrice: number; newPrice: number; months: number }

/**
 * Renouveler prolonge la date de fin, même pendant le délai de grâce.
 * Changer d'offre prend effet tout de suite : les jours restants sont convertis selon le rapport des prix.
 */
export function nextEnd({ samePlan, paidUntil, oldPrice, newPrice, months }: Period, now = new Date()): Date {
  const state = subscriptionState(paidUntil, now)
  if (samePlan && (state === 'active' || state === 'grace')) return addMonths(paidUntil!, months)
  const left = state === 'active' ? paidUntil!.getTime() - now.getTime() : 0
  return addMonths(new Date(now.getTime() + (newPrice > 0 ? (left * oldPrice) / newPrice : 0)), months)
}
