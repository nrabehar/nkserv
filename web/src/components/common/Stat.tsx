import { cn } from 'cn'
import type { ReactNode } from 'react'

type Props = { label: string; value: ReactNode; note?: ReactNode; alert?: boolean; children?: ReactNode }

/** Un chiffre, ce qu'il mesure et sa limite. */
export function Stat({ label, value, note, alert, children }: Props) {
  return (
    <div className="bg-card ring-foreground/10 grid content-start gap-1 rounded-xl p-4 ring-1">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className={cn('text-2xl font-semibold tracking-tight tabular-nums', alert && 'text-destructive')}>{value}</p>
      {note && <p className="text-muted-foreground text-xs">{note}</p>}
      {children && <div className="mt-1">{children}</div>}
    </div>
  )
}
