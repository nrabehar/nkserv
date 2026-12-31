import { type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import { NODE_HEIGHT, NODE_WIDTH, type Point, VOLUME_HEIGHT } from './layout.ts'

export type View = Point & { zoom: number }

const PADDING = { x: 72, y: 80 }
const clampZoom = (zoom: number) => Math.min(2, Math.max(0.4, zoom))
/** Agrandit autour d'un point de l'écran, qui ne bouge pas. */
const zoomAt = (view: View, factor: number, at: Point): View => {
  const zoom = clampZoom(view.zoom * factor)
  const ratio = zoom / view.zoom
  return { zoom, x: at.x - (at.x - view.x) * ratio, y: at.y - (at.y - view.y) * ratio }
}

/** La partie visible du tableau : molette et doigts la déplacent, Ctrl ou deux doigts l'agrandissent. */
export function useViewport(ref: RefObject<HTMLDivElement | null>, ready: boolean) {
  const [view, setView] = useState<View>({ ...PADDING, zoom: 1 })
  const [gliding, setGliding] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const pinching = useRef(false)
  useEffect(() => () => clearTimeout(timer.current), [])

  /** Un mouvement voulu par un bouton glisse ; celui de la main suit la main. */
  const glide = useCallback((next: (view: View) => View) => {
    clearTimeout(timer.current)
    setGliding(true)
    timer.current = setTimeout(() => setGliding(false), 300)
    setView(next)
  }, [])

  const fitted = (points: Point[]): View | undefined => {
    const rect = ref.current?.getBoundingClientRect()
    if (!rect || !points.length) return
    const x = Math.min(...points.map((point) => point.x))
    const y = Math.min(...points.map((point) => point.y))
    const width = Math.max(...points.map((point) => point.x)) + NODE_WIDTH - x
    const height = Math.max(...points.map((point) => point.y)) + NODE_HEIGHT + VOLUME_HEIGHT - y
    const margin = Math.min(PADDING.x, rect.width / 12)
    const zoom = clampZoom(Math.min(1, (rect.width - margin * 2) / width, (rect.height - PADDING.y * 2) / height))
    return {
      zoom,
      x: Math.max(16, (rect.width - width * zoom) / 2) - x * zoom,
      y: Math.max(PADDING.y, (rect.height - height * zoom) / 2) - y * zoom,
    }
  }

  const zoomBy = (factor: number) => {
    const rect = ref.current!.getBoundingClientRect()
    glide((current) => zoomAt(current, factor, { x: rect.width / 2, y: rect.height / 2 }))
  }

  useEffect(() => {
    const element = ref.current
    if (!element || !ready) return
    // React écoute la molette sans pouvoir empêcher le défilement : il faut l'écouter ici.
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      if (!event.ctrlKey && !event.metaKey)
        return setView((current) => ({ ...current, x: current.x - event.deltaX, y: current.y - event.deltaY }))
      const rect = element.getBoundingClientRect()
      const at = { x: event.clientX - rect.left, y: event.clientY - rect.top }
      setView((current) => zoomAt(current, Math.exp(-event.deltaY * 0.01), at))
    }
    let last: (Point & { distance: number }) | undefined
    const measure = ({ touches: [a, b] }: TouchEvent) => {
      if (!a || !b) return
      const rect = element.getBoundingClientRect()
      return {
        distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
        x: (a.clientX + b.clientX) / 2 - rect.left,
        y: (a.clientY + b.clientY) / 2 - rect.top,
      }
    }
    const onStart = (event: TouchEvent) => {
      last = measure(event)
      if (last) pinching.current = true
    }
    const onMove = (event: TouchEvent) => {
      const before = last
      const now = measure(event)
      if (!before || !now) return
      event.preventDefault()
      last = now
      setView((current) => {
        const next = zoomAt(current, now.distance / before.distance, before)
        return { ...next, x: next.x + now.x - before.x, y: next.y + now.y - before.y }
      })
    }
    const onEnd = (event: TouchEvent) => {
      if (event.touches.length < 2) last = undefined
      if (!event.touches.length) pinching.current = false
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    element.addEventListener('touchstart', onStart)
    element.addEventListener('touchmove', onMove, { passive: false })
    element.addEventListener('touchend', onEnd)
    element.addEventListener('touchcancel', onEnd)
    return () => {
      element.removeEventListener('wheel', onWheel)
      element.removeEventListener('touchstart', onStart)
      element.removeEventListener('touchmove', onMove)
      element.removeEventListener('touchend', onEnd)
      element.removeEventListener('touchcancel', onEnd)
    }
  }, [ref, ready])

  return { view, setView, gliding, glide, fitted, zoomBy, pinching }
}
