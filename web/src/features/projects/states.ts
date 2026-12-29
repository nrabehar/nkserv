import type { ServiceSummary } from '@/api/types'

/** Combien de services dans chaque état, les plus nombreux d'abord. */
export function countStates(services: ServiceSummary[]): [string, number][] {
  const counts = new Map<string, number>()
  for (const { state } of services) counts.set(state, (counts.get(state) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])
}
