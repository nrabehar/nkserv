import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

type Props = { icon?: LucideIcon; title: ReactNode; description?: ReactNode; actions?: ReactNode }

export function PageHeader({ icon: Icon, title, description, actions }: Props) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-3">
        {Icon && (
          <span className="border-border bg-muted text-muted-foreground flex size-10 flex-none items-center justify-center rounded-lg border">
            <Icon className="size-5 stroke-[1.5]" />
          </span>
        )}
        <div className="min-w-0 space-y-1">
          <h1 className="text-xl font-semibold tracking-[-0.01em] break-words">{title}</h1>
          {description && <div className="text-muted-foreground text-sm">{description}</div>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
