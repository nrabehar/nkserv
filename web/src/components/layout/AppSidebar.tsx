import { cn } from 'cn'
import { ChevronRight, EllipsisVertical, LogOut, Monitor, Moon, PanelLeft, Sun, User } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import type { Me } from '@/api/types'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { usePendingPayments } from '@/features/admin/useAdminPayments'
import { useUpdate } from '@/features/admin/useUpdate'
import { href, navigate, useRoute } from '@/hooks/useRoute'
import { type Theme, setTheme, useTheme } from '@/hooks/useTheme'
import { NAVIGATION, settings } from './navigation.ts'

type Props = { me: Me; onLogout: () => void; collapsed?: boolean; onToggle?: () => void; onNavigate?: () => void }

const itemClass = (active: boolean, collapsed = false) =>
  cn(
    'focus-visible:ring-ring flex flex-none items-center rounded-lg font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset',
    active
      ? 'bg-sidebar-accent text-sidebar-accent-foreground'
      : 'text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
    collapsed && 'justify-center px-0!',
  )

const Badge = ({ children }: { children: ReactNode }) => (
  <span className="bg-primary text-primary-foreground rounded-full px-1.5 text-xs">{children}</span>
)

export function AppSidebar({ me, onLogout, collapsed = false, onToggle, onNavigate }: Props) {
  const { page, params } = useRoute()
  const admin = me.role === 'admin'
  const update = useUpdate(admin)
  const waiting = usePendingPayments(admin)
  const badges: Record<string, number> = { 'admin/mises-a-jour': update?.available ? 1 : 0, 'admin/paiements': waiting }
  const here = [page, params[0]].filter(Boolean).join('/')
  const groups = settings(me.role)
  const isCurrent = (to: string) => to === here || (to === page && !groups.some((g) => g.items.some((i) => i.to === here)))
  const activeGroup = groups.find((group) => group.items.some((item) => isCurrent(item.to)))?.label
  const [picked, setPicked] = useState<{ from?: string; open?: string }>()
  // Un groupe s'ouvre avec sa page ; le choix fait à la main tient jusqu'au changement de groupe.
  const open = picked && picked.from === activeGroup ? picked.open : activeGroup
  return (
    <div className="text-sidebar-foreground flex min-h-0 flex-1 flex-col gap-4 p-4">
      <nav aria-label="Menu principal" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
        {NAVIGATION.map((item) => {
          const active = page === item.to || !!item.also?.includes(page)
          return (
            <a
              key={item.label}
              href={href(item.to)}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              aria-label={item.label}
              title={collapsed ? item.label : undefined}
              className={cn(itemClass(active, collapsed), 'h-9 gap-2 px-2 text-sm')}
            >
              <item.icon className="text-sidebar-foreground size-4 flex-none" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </a>
          )
        })}
        {collapsed ? (
          <div aria-hidden className="bg-sidebar-border my-2 h-px flex-none" />
        ) : (
          <span className="text-muted-foreground/70 flex-none px-2 pt-4 pb-1 text-xs">Réglages</span>
        )}
        {groups.map((group) => {
          const active = activeGroup === group.label
          const total = group.items.reduce((sum, item) => sum + (badges[item.to] ?? 0), 0)
          if (collapsed)
            return (
              <DropdownMenu key={group.label}>
                <DropdownMenuTrigger
                  aria-label={group.label}
                  title={group.label}
                  className={cn(itemClass(active, true), 'h-10 text-sm')}
                >
                  <group.icon className="text-sidebar-foreground size-4 flex-none" />
                </DropdownMenuTrigger>
                <DropdownMenuContent side="right" align="start" className="w-48">
                  {group.items.map((item) => (
                    <DropdownMenuItem key={item.to} onClick={() => navigate(item.to)}>
                      {item.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )
          const shown = open === group.label
          return (
            <div key={group.label} className="flex flex-none flex-col">
              <button
                type="button"
                aria-expanded={shown}
                onClick={() => setPicked({ from: activeGroup, open: shown ? undefined : group.label })}
                className={cn(
                  itemClass(active && !shown),
                  'h-10 gap-2 px-2 text-left text-sm',
                  active && 'text-sidebar-accent-foreground',
                )}
              >
                <group.icon className="text-sidebar-foreground size-4 flex-none" />
                <span className="flex-1 truncate">{group.label}</span>
                {!shown && total > 0 && <Badge>{total}</Badge>}
                <ChevronRight aria-hidden className={cn('size-3.5 flex-none transition-transform', shown && 'rotate-90')} />
              </button>
              {shown && (
                <div className="border-sidebar-border mt-1 ml-4 flex flex-col gap-0.5 border-l pl-2">
                  {group.items.map((item) => (
                    <a
                      key={item.to}
                      href={href(item.to)}
                      onClick={onNavigate}
                      aria-current={isCurrent(item.to) ? 'page' : undefined}
                      className={cn(itemClass(isCurrent(item.to)), 'h-8 rounded-md px-2 text-[13px]')}
                    >
                      <span className="flex-1 truncate">{item.label}</span>
                      {!!badges[item.to] && <Badge>{badges[item.to]}</Badge>}
                    </a>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </nav>
      <div className="border-sidebar-border -mx-4 flex-none border-t px-4 pt-3">
        <div className={cn('flex items-center gap-2', collapsed && 'flex-col')}>
          <AccountMenu me={me} onLogout={onLogout} collapsed={collapsed} />
          {onToggle && (
            <button
              type="button"
              aria-label={collapsed ? 'Déplier le menu' : 'Replier le menu'}
              aria-expanded={!collapsed}
              onClick={onToggle}
              className={cn(
                'border-input text-muted-foreground hover:bg-sidebar-accent hover:text-foreground flex flex-none items-center justify-center rounded-lg border transition-colors',
                collapsed ? 'size-8' : 'size-10',
              )}
            >
              <PanelLeft className="size-4" />
            </button>
          )}
        </div>
        {!collapsed && <p className="text-muted-foreground/80 mt-3 truncate text-center text-[11px]">Offre {me.plan}</p>}
      </div>
    </div>
  )
}

function AccountMenu({ me, onLogout, collapsed }: { me: Me; onLogout: () => void; collapsed: boolean }) {
  const theme = useTheme()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Menu du compte"
        className={cn(
          'border-input hover:bg-sidebar-accent focus-visible:ring-ring flex h-10 w-full min-w-0 flex-1 items-center gap-2.5 rounded-lg border px-2 text-left text-sm font-medium outline-none focus-visible:ring-2',
          collapsed && 'size-8 flex-none justify-center px-0',
        )}
      >
        <span className="bg-border grid size-6 flex-none place-items-center rounded-full text-[10px] font-semibold uppercase">
          {me.email.slice(0, 2)}
        </span>
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1 truncate">{me.email}</span>
            <EllipsisVertical className="text-muted-foreground size-4 flex-none" />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-56">
        <DropdownMenuItem onClick={() => navigate('compte')}>
          <User /> Compte
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Thème</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={theme} onValueChange={(value) => setTheme(value as Theme)}>
            <DropdownMenuRadioItem value="light">
              <Sun /> Clair
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="dark">
              <Moon /> Sombre
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="system">
              <Monitor /> Système
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onLogout}>
          <LogOut /> Se déconnecter
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
