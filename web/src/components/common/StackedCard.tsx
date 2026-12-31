import { cn } from 'cn'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

type Props = { title: string; icon: LucideIcon; action?: ReactNode; className?: string; children: ReactNode }

/** Un titre discret sur le cadre, le contenu sur sa feuille. */
export function StackedCard({ title, icon: Icon, action, className, children }: Props) {
  return (
    <section className="app-stack min-w-0">
      <header className="text-muted-foreground flex min-h-8 items-center gap-2 px-4 py-1.5 text-xs tracking-wide">
        <Icon className="size-3.5 flex-none" />
        <h2 className="flex-1 truncate">{title}</h2>
        {action}
      </header>
      <div className={cn('app-sheet overflow-hidden p-4', className)}>{children}</div>
    </section>
  )
}
