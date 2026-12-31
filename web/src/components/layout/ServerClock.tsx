import { Clock } from 'lucide-react'
import { useNow } from '@/hooks/useNow'

/** Les tâches planifiées suivent l'heure UTC : la voir évite de la calculer. */
export function ServerClock() {
  return (
    <span
      title="Heure des tâches planifiées"
      className="border-input text-muted-foreground flex h-8 flex-none items-center gap-2 rounded-lg border px-2.5 text-xs max-lg:hidden"
    >
      <Clock aria-hidden className="size-3" />
      <span className="text-foreground font-medium tabular-nums">{new Date(useNow()).toISOString().slice(11, 19)}</span>
      <span className="bg-muted rounded-full px-1.5 py-0.5 text-[11px]">UTC</span>
    </span>
  )
}
