import { type ReactNode, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

let target: HTMLElement | null = null
const listeners = new Set<() => void>()
const setTarget = (element: HTMLElement | null) => {
  target = element
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** L'endroit de l'en-tête que remplit la page affichée. */
export const HeaderTarget = () => <div ref={setTarget} className="flex flex-none items-center gap-2 empty:hidden" />

export function HeaderSlot({ children }: { children: ReactNode }) {
  const element = useSyncExternalStore(subscribe, () => target)
  return element && createPortal(children, element)
}
