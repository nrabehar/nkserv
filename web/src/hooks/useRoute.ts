import { useSyncExternalStore } from 'react'

const subscribe = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}
const readHash = () => window.location.hash.replace(/^#\/?/, '')

/** Chaque écran a son adresse : `service/<id>/journaux`, `admin/prix`… */
export function useRoute() {
  const hash = useSyncExternalStore(subscribe, readHash)
  const [page = '', first, second, third] = hash.split('/')
  return { page, params: [first, second, third] as const }
}

export const href = (...parts: string[]) => `#/${parts.filter(Boolean).join('/')}`
export const navigate = (...parts: string[]) => {
  window.location.hash = href(...parts)
}
