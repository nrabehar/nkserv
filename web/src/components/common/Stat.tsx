import { cn } from 'cn'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

type Props = {
  label: string
  value: ReactNode
  note?: ReactNode
  alert?: boolean
  icon?: LucideIcon
  href?: string
  children?: ReactNode
}

/** Un chiffre, ce qu'il mesure et sa limite. */
export function Stat({ label, value, note, alert, icon: Icon, href, children }: Props) {
  return (
    <div className={cn('app-stack relative flex min-w-0 flex-col', href && 'app-stack-hover')}>
      <p className="text-muted-foreground flex min-h-8 items-center gap-2 px-4 py-1.5 text-xs tracking-wide">
        {Icon && <Icon className="size-3.5 flex-none" />}
        <span className="truncate">{label}</span>
      </p>
      <div className="app-sheet grid flex-1 content-start gap-2 p-4">
        <p className={cn('text-xl leading-7 font-semibold tracking-wide tabular-nums', alert && 'text-destructive')}>{value}</p>
        {note && <p className="text-muted-foreground text-xs">{note}</p>}
        {children && <div>{children}</div>}
      </div>
      {href && (
        <a
          href={href}
          aria-label={label}
          className="focus-visible:ring-ring absolute inset-0 rounded-xl outline-none focus-visible:ring-2"
        />
      )}
    </div>
  )
}
