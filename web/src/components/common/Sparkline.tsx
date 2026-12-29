import { cn } from 'cn'

/** La tendance en un trait : les dernières mesures, sans axes. */
export function Sparkline({ values, max, className }: { values: number[]; max?: number; className?: string }) {
  const top = Math.max(max ?? 0, ...values) || 1
  const step = 100 / Math.max(values.length - 1, 1)
  const line = values.map((value, index) => `${index * step},${31 - (value / top) * 30}`).join(' ')
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden className={cn('text-chart-1 h-8 w-full', className)}>
      {values.length > 1 && (
        <>
          <polygon points={`0,32 ${line} 100,32`} fill="currentColor" opacity="0.12" />
          <polyline points={line} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        </>
      )}
    </svg>
  )
}
