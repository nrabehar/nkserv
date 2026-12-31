import { type PointerEvent, type ReactNode, useEffect, useRef } from 'react'

type Props = { ratio: number; onRatio: (ratio: number) => void; onClose: () => void; children: ReactNode }

const RATIO = 'nkserv:volet'
export const DEFAULT_RATIO = 0.6
const clamp = (ratio: number) => Math.min(0.7, Math.max(0.45, ratio))
export const readRatio = () => clamp(Number(localStorage.getItem(RATIO)) || DEFAULT_RATIO)

/** Le service s'ouvre à droite, le projet reste visible. Son bord se tire pour l'élargir. */
export function ServiceDrawer({ ratio, onRatio, onClose, children }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      // Échap ferme d'abord ce qui est ouvert par-dessus, et ne quitte pas un champ ni le terminal.
      const busy = '[role=dialog], [role=alertdialog], [role=menu], [role=listbox], input, textarea, [contenteditable=true]'
      if ((event.target as HTMLElement).closest(busy) || document.querySelector('[role=dialog], [role=alertdialog]')) return
      onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])
  const resize = (event: PointerEvent<HTMLDivElement>) => {
    const { right, width } = ref.current!.parentElement!.getBoundingClientRect()
    const handle = event.currentTarget
    handle.setPointerCapture(event.pointerId)
    let next = ratio
    handle.onpointermove = (move) => {
      next = clamp((right - move.clientX) / width)
      onRatio(next)
    }
    handle.onpointerup = () => {
      handle.onpointermove = handle.onpointerup = null
      localStorage.setItem(RATIO, String(next))
    }
  }
  return (
    <aside
      ref={ref}
      aria-label="Service"
      style={{ '--volet': `${ratio * 100}%` } as React.CSSProperties}
      className="animate-in slide-in-from-right-full border-border bg-background absolute inset-y-0 right-0 z-20 flex w-full flex-col duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:animate-none lg:top-3 lg:w-(--volet) lg:rounded-tl-xl lg:border-t lg:border-l"
    >
      <div
        aria-hidden
        title="Tirer pour élargir, double-clic pour revenir"
        onPointerDown={resize}
        onDoubleClick={() => {
          localStorage.removeItem(RATIO)
          onRatio(DEFAULT_RATIO)
        }}
        className="absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize touch-none max-lg:hidden"
      />
      {children}
    </aside>
  )
}
