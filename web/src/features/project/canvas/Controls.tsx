import { cn } from 'cn'
import { Lock, LockOpen, type LucideIcon, Maximize, Minus, Plus, Workflow } from 'lucide-react'

type Props = {
  zoom: number
  locked: boolean
  onZoom: (factor: number) => void
  onFit: () => void
  onTidy: () => void
  onToggleLock: () => void
}

export function Controls({ zoom, locked, onZoom, onFit, onTidy, onToggleLock }: Props) {
  return (
    <div className="border-border bg-card absolute bottom-5 left-6 flex flex-col items-center gap-0.5 rounded-xl border p-1 shadow-sm max-sm:left-4">
      <span className="text-muted-foreground flex h-7 w-8 items-center justify-center text-[10px] font-medium tabular-nums">
        {Math.round(zoom * 100)} %
      </span>
      <span aria-hidden className="bg-border mb-0.5 h-px w-6" />
      <Control icon={Plus} label="Agrandir" onClick={() => onZoom(1.2)} />
      <Control icon={Minus} label="Réduire" onClick={() => onZoom(1 / 1.2)} />
      <Control icon={Maximize} label="Tout voir" onClick={onFit} />
      <Control icon={Workflow} label="Ranger" disabled={locked} onClick={onTidy} />
      <Control
        icon={locked ? Lock : LockOpen}
        label={locked ? 'Déverrouiller les cartes' : 'Verrouiller les cartes'}
        pressed={locked}
        onClick={onToggleLock}
      />
    </div>
  )
}

type ControlProps = { icon: LucideIcon; label: string; pressed?: boolean; disabled?: boolean; onClick: () => void }

const Control = ({ icon: Icon, label, pressed, disabled, onClick }: ControlProps) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    aria-pressed={pressed}
    disabled={disabled}
    onClick={onClick}
    className={cn(
      'text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring flex size-8 items-center justify-center rounded-lg transition-colors outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-40',
      pressed && 'bg-accent text-foreground',
    )}
  >
    <Icon className="size-3.5" />
  </button>
)
