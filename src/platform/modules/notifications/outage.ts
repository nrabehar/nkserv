// Quand prévenir qu'une application est tombée, puis revenue. Logique pure.
export type Watched = { id: string; name: string; userId: string; up: boolean; restarts: number }
export type Outage = { since: number; upSince?: number; alerted: boolean; restarts: number }
export type OutageEvent = { service: Watched; kind: 'down' | 'up'; since: number }

/** Une panne doit durer `delayMs` pour alerter, et un retour aussi : une application qui clignote n'inonde pas. */
export function detectOutages(states: Map<string, Outage>, services: Watched[], now: number, delayMs: number): OutageEvent[] {
  const events: OutageEvent[] = []
  for (const service of services) {
    const state = states.get(service.id)
    const up = service.up && !(state && service.restarts > state.restarts)
    if (!up) {
      const current = state ?? { since: now, alerted: false, restarts: service.restarts }
      current.upSince = undefined
      current.restarts = service.restarts
      states.set(service.id, current)
      if (!current.alerted && now - current.since >= delayMs) {
        current.alerted = true
        events.push({ service, kind: 'down', since: current.since })
      }
    } else if (state) {
      state.upSince ??= now
      if (now - state.upSince >= delayMs) {
        states.delete(service.id)
        if (state.alerted) events.push({ service, kind: 'up', since: state.since })
      }
    }
  }
  return events
}
