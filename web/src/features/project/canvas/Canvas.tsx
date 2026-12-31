import { type KeyboardEvent, type PointerEvent, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { Access, ServiceCardData } from '@/api/types'
import { useServiceActions } from '@/features/service/useServiceActions'
import { Connections } from './Connections.tsx'
import { Controls } from './Controls.tsx'
import { EmptyCanvas } from './EmptyCanvas.tsx'
import { type Card, cardHeight, connectionLines, NODE_WIDTH, placeServices, type Point } from './layout.ts'
import { ServiceNode } from './ServiceNode.tsx'
import { useViewport, type View } from './useViewport.ts'

type Props = {
  services: ServiceCardData[]
  environmentId: string
  access: Access
  selectedId?: string
  /** Largeur que le volet couvre à droite, de 0 à 1. */
  covered: number
  reload: () => Promise<unknown>
  /** Sans identifiant : ferme le service ouvert. */
  onOpen: (id?: string, tab?: string) => void
}

const LOCK = 'nkserv:tableau-verrouille'
const ARROWS: Record<string, Point> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
}
const readPositions = (key: string): Record<string, Point> => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '{}')
  } catch {
    return {}
  }
}

/** Les services d'un environnement et leurs liens. Un clic ouvre le volet, un clic droit donne les actions. */
export function Canvas({ services, environmentId, access, selectedId, covered, reload, onOpen }: Props) {
  const key = `nkserv:tableau:${environmentId}`
  const ref = useRef<HTMLDivElement>(null)
  const { view, setView, gliding, glide, fitted, zoomBy, pinching } = useViewport(ref, services.length > 0)
  const { dialog, ...actions } = useServiceActions(reload)
  const [saved, setSaved] = useState(() => readPositions(key))
  const [locked, setLocked] = useState(() => localStorage.getItem(LOCK) === 'oui')
  const [hovered, setHovered] = useState<string>()
  const moved = useRef(false)
  const [columns] = useState(() => Math.min(4, Math.max(1, Math.floor(window.innerWidth / (NODE_WIDTH + 72)))))

  const place = (positions: Record<string, Point>) =>
    placeServices(
      services.map((service) => service.id),
      services.flatMap((service) => service.uses.map((target) => ({ source: service.id, target }))),
      positions,
      columns,
    )
  const positions = place(saved)
  const lines = useMemo(() => {
    const cards: Record<string, Card> = {}
    for (const { id, volumes } of services) cards[id] = { ...positions[id]!, height: cardHeight(volumes.length > 0) }
    return connectionLines(
      services.flatMap((service) => service.uses.map((target) => ({ source: service.id, target }))),
      cards,
    )
  }, [services, positions])
  const running = new Set(services.filter((service) => service.state === 'en marche').map((service) => service.id))

  const store = (next: Record<string, Point>) => {
    setSaved(next)
    localStorage.setItem(key, JSON.stringify(next))
  }

  // Au premier affichage, tout se voit.
  const shown = services.length > 0
  const first = useRef<View>(undefined)
  useEffect(() => {
    const next = shown && fitted(Object.values(positions))
    if (!next) return
    first.current = next
    setView(next)
    // oxlint-disable-next-line react-hooks/exhaustive-deps, react/exhaustive-effect-dependencies
  }, [shown])

  // Le volet s'ouvre : la carte choisie se décale si elle est dessous. Il se ferme : le tableau revient,
  // sauf si on l'a déplacé entre-temps.
  const panned = useRef<{ from: View; to: View }>(undefined)
  useEffect(() => {
    const current = first.current ?? view
    first.current = undefined
    const last = panned.current
    const card = selectedId && positions[selectedId]
    const rect = ref.current?.getBoundingClientRect()
    if (!card || !rect) {
      panned.current = undefined
      if (last?.to === current) glide(() => last.from)
      return
    }
    const left = current.x + card.x * current.zoom
    const width = NODE_WIDTH * current.zoom
    const visible = rect.width * (1 - covered)
    if (visible < width || (left >= 24 && left + width <= visible - 24)) return
    const to = { ...current, x: current.x + Math.max((visible - width) / 2, 24) - left }
    panned.current = { from: last?.to === current ? last.from : current, to }
    glide(() => to)
    // oxlint-disable-next-line react-hooks/exhaustive-deps, react/exhaustive-effect-dependencies
  }, [selectedId, covered])

  /** Déplace une carte, ou le tableau quand on saisit le fond. */
  const drag = (event: PointerEvent, id?: string) => {
    if (event.button !== 0) return
    const start = { x: event.clientX, y: event.clientY }
    const from = id ? positions[id]! : { x: view.x, y: view.y }
    let last = saved
    moved.current = false
    const onMove = (next: globalThis.PointerEvent) => {
      const dx = next.clientX - start.x
      const dy = next.clientY - start.y
      if (!moved.current && Math.hypot(dx, dy) < 4) return
      moved.current = true
      if (pinching.current) return
      if (!id) setView((current) => ({ ...current, x: from.x + dx, y: from.y + dy }))
      else if (!locked) {
        last = { ...last, [id]: { x: from.x + dx / view.zoom, y: from.y + dy / view.zoom } }
        setSaved(last)
      }
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      if (id && moved.current && !locked) store(last)
      if (!id && !moved.current) onOpen()
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  const fit = (next = positions) => glide((current) => fitted(Object.values(next)) ?? current)
  const tidy = () => {
    const before = saved
    store({})
    fit(place({}))
    if (Object.keys(before).length)
      toast.success('Cartes rangées', {
        action: {
          label: 'Annuler',
          onClick: () => {
            store(before)
            fit(place(before))
          },
        },
      })
  }
  const toggleLock = () => {
    localStorage.setItem(LOCK, locked ? 'non' : 'oui')
    setLocked(!locked)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.target as Node) || event.ctrlKey || event.metaKey || event.altKey) return
    const arrow = ARROWS[event.key]
    const id = (event.target as HTMLElement).closest<HTMLElement>('[data-node]')?.dataset.node
    if (event.key === 'Escape') onOpen()
    else if (event.key === '+' || event.key === '=') zoomBy(1.2)
    else if (event.key === '-') zoomBy(1 / 1.2)
    else if (event.key === '0') fit()
    else if (arrow) {
      event.preventDefault()
      if (!id) setView((current) => ({ ...current, x: current.x - arrow.x * 40, y: current.y - arrow.y * 40 }))
      else if (!locked) {
        const step = event.shiftKey ? 50 : 10
        const from = positions[id]!
        store({ ...saved, [id]: { x: from.x + arrow.x * step, y: from.y + arrow.y * step } })
      }
    }
  }

  if (!shown) return <EmptyCanvas environmentId={environmentId} canCreate={access === 'owner'} />
  return (
    <>
      <div
        ref={ref}
        role="application"
        aria-label="Tableau des services"
        tabIndex={0}
        className="app-dots focus-visible:ring-ring absolute inset-0 cursor-grab touch-none overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-inset active:cursor-grabbing"
        style={{
          backgroundSize: `${22 * view.zoom}px ${22 * view.zoom}px`,
          backgroundPosition: `${view.x}px ${view.y}px`,
        }}
        onPointerDown={(event) => event.target === event.currentTarget && drag(event)}
        onKeyDown={onKeyDown}
      >
        <div
          className="pointer-events-none absolute top-0 left-0 origin-top-left motion-reduce:transition-none!"
          style={{
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
            transition: gliding ? 'transform 300ms ease' : undefined,
          }}
        >
          <Connections lines={lines} running={running} activeId={hovered ?? selectedId} />
          {services.map((service) => {
            const { x, y } = positions[service.id]!
            return (
              <div
                key={service.id}
                data-node={service.id}
                className="pointer-events-auto absolute"
                style={{ left: x, top: y }}
                onPointerDown={(event) => {
                  event.stopPropagation()
                  drag(event, service.id)
                }}
                // Relâcher une carte déplacée n'est pas un clic.
                onClickCapture={(event) => {
                  if (moved.current) event.stopPropagation()
                  moved.current = false
                }}
                onPointerEnter={() => setHovered(service.id)}
                onPointerLeave={() => setHovered(undefined)}
              >
                <ServiceNode
                  service={service}
                  access={access}
                  selected={service.id === selectedId}
                  uses={services.filter((other) => service.uses.includes(other.id)).map((other) => other.name)}
                  actions={actions}
                  onOpen={(tab) => onOpen(service.id === selectedId && tab === undefined ? undefined : service.id, tab)}
                />
              </div>
            )
          })}
        </div>
      </div>
      {!selectedId && (
        <span className="app-label pointer-events-none absolute right-6 bottom-5 max-md:hidden">
          Glisser pour déplacer · Ctrl + molette pour agrandir · clic droit pour les actions
        </span>
      )}
      <Controls zoom={view.zoom} locked={locked} onZoom={zoomBy} onFit={() => fit()} onTidy={tidy} onToggleLock={toggleLock} />
      {dialog}
    </>
  )
}
