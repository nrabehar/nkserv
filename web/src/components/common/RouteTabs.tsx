type Tab = { label: string; href: string; active: boolean }

/** Des onglets qui sont des liens : chaque vue a sa propre adresse. */
export function RouteTabs({ label, tabs }: { label: string; tabs: Tab[] }) {
  return (
    <nav aria-label={label} className="flex gap-1 overflow-x-auto border-b">
      {tabs.map((tab) => (
        <a
          key={tab.href}
          href={tab.href}
          aria-current={tab.active ? 'page' : undefined}
          className="text-muted-foreground hover:text-foreground aria-[current=page]:border-foreground aria-[current=page]:text-foreground -mb-px border-b-2 border-transparent px-3 py-2 text-sm font-medium whitespace-nowrap"
        >
          {tab.label}
        </a>
      ))}
    </nav>
  )
}
