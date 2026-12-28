export type DailySpend = { day: string; amount: number }

const DAY_MS = 86_400_000

/** Complète les jours sans dépense, pour que le graphique couvre toute la période. */
export function fillDays(days: DailySpend[], count = 30, now = Date.now()): DailySpend[] {
  const amounts = new Map(days.map(({ day, amount }) => [day, amount]))
  return Array.from({ length: count }, (_, index) => {
    const day = new Date(now - (count - 1 - index) * DAY_MS).toISOString().slice(0, 10)
    return { day, amount: amounts.get(day) ?? 0 }
  })
}
