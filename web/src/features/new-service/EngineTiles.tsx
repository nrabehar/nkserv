import { cn } from 'cn'
import { ENGINE_ICONS } from '@/components/common/ServiceIcon'
import { ENGINES } from './presets.ts'

export function EngineTiles({ value, onChange }: { value: string; onChange: (engine: string) => void }) {
  return (
    <div role="group" aria-label="Moteur" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {ENGINES.map(({ value: engine, label }) => {
        const Icon = ENGINE_ICONS[engine]!
        return (
          <button
            key={engine}
            type="button"
            aria-pressed={engine === value}
            onClick={() => onChange(engine)}
            className={cn(
              'hover:bg-foreground/5 focus-visible:ring-ring flex h-11 items-center justify-center gap-2.5 rounded-lg border text-sm font-medium outline-none focus-visible:ring-2',
              engine === value && 'border-foreground/40 bg-foreground/10',
            )}
          >
            <span aria-hidden className="contents">
              <Icon className="size-5" />
            </span>
            {label}
          </button>
        )
      })}
    </div>
  )
}
