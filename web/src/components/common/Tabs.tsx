import { cn } from 'cn'

export type Tab = { key: string; label: string; href: string; badge?: string }

/** Barre d'onglets : chaque onglet est une adresse. */
export function TabBar({ tabs, active, label }: { tabs: Tab[]; active: string; label: string }) {
  return (
    <nav aria-label={label} className="app-stack flex w-full flex-none gap-0.5 overflow-x-auto p-[3px] [scrollbar-width:none]">
      {tabs.map((tab) => (
        <a
          key={tab.key}
          href={tab.href}
          aria-current={tab.key === active ? 'page' : undefined}
          className={cn(
            'text-muted-foreground hover:text-foreground flex h-8 flex-none items-center gap-1.5 rounded-[9px] border border-transparent px-2.5 text-sm font-medium transition-colors',
            tab.key === active && 'border-border bg-background text-foreground shadow-xs',
          )}
        >
          {tab.label}
          {tab.badge && <span className="bg-primary text-primary-foreground rounded-full px-1.5 text-xs">{tab.badge}</span>}
        </a>
      ))}
    </nav>
  )
}
