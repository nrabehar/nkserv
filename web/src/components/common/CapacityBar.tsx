import { cn } from 'cn'

export type Segment = { label: string; value: number }

const COLORS = ['bg-chart-1', 'bg-chart-2', 'bg-chart-3', 'bg-chart-4', 'bg-chart-5']

type Props = {
  title: string
  segments: Segment[]
  max: number
  format: (value: number) => string
  /** Part que prendrait un ajout en cours de saisie, dessinée en hachures. */
  preview?: number
}

/** La signature de nkserv : qui occupe quoi dans la limite du compte. */
export function CapacityBar({ title, segments, max, format, preview = 0 }: Props) {
  const used = segments.reduce((total, segment) => total + segment.value, 0)
  const total = used + preview
  const width = (value: number) => `${max > 0 ? (Math.min(value, max) / max) * 100 : 0}%`
  const free = Math.max(0, max - total)
  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium">{title}</span>
        <span className={cn('font-mono text-xs tabular-nums', total > max ? 'text-destructive' : 'text-muted-foreground')}>
          {format(total)} sur {format(max)}
        </span>
      </div>
      <div
        className="bg-muted flex h-2.5 gap-px overflow-hidden rounded-full"
        role="meter"
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={total}
      >
        {segments.map(
          (segment, index) =>
            segment.value > 0 && (
              <span
                key={segment.label}
                title={`${segment.label} : ${format(segment.value)}`}
                className={COLORS[index % COLORS.length]}
                style={{ width: width(segment.value) }}
              />
            ),
        )}
        {preview > 0 && (
          <span
            className={cn(
              'bg-[repeating-linear-gradient(45deg,currentColor_0_3px,transparent_3px_6px)]',
              total > max ? 'text-destructive' : 'text-foreground',
            )}
            style={{ width: width(preview) }}
          />
        )}
      </div>
      <ul className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {segments.map(
          (segment, index) =>
            segment.value > 0 && (
              <li key={segment.label} className="flex items-center gap-1.5">
                <span className={cn('size-2 rounded-xs', COLORS[index % COLORS.length])} />
                {segment.label} <span className="font-mono tabular-nums">{format(segment.value)}</span>
              </li>
            ),
        )}
        <li className="ml-auto">{total > max ? `Dépassement de ${format(total - max)}` : `${format(free)} libres`}</li>
      </ul>
    </div>
  )
}
