import { useSyncExternalStore } from 'react'

export type Theme = 'light' | 'dark' | 'system'

const KEY = 'nkserv:theme'
const media = window.matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()

const readTheme = (): Theme => (localStorage.getItem(KEY) as Theme | null) ?? 'system'
const applyTheme = () => {
  const theme = readTheme()
  document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && media.matches))
  for (const listener of listeners) listener()
}

/** À appeler avant le premier affichage pour éviter un éclair de couleur. */
export function initTheme() {
  applyTheme()
  media.addEventListener('change', applyTheme)
}

export function setTheme(theme: Theme) {
  localStorage.setItem(KEY, theme)
  applyTheme()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export const useTheme = () => useSyncExternalStore(subscribe, readTheme)
