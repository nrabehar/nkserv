import { Ban, CalendarClock, Menu } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { api } from '@/api/client'
import type { Me } from '@/api/types'
import { TabBar } from '@/components/common/Tabs'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { href, useRoute } from '@/hooks/useRoute'
import { runAction } from '@/lib/feedback'
import { ActingBanner } from './ActingBanner.tsx'
import { AppSidebar } from './AppSidebar.tsx'
import { HeaderTarget } from './HeaderSlot.tsx'
import { CommandMenu } from './CommandMenu.tsx'
import { INFRASTRUCTURE, OVERVIEW } from './navigation.ts'
import { NotificationsMenu } from './NotificationsMenu.tsx'
import { ServerClock } from './ServerClock.tsx'
import { ScopeBar } from './ScopeBar.tsx'

type Props = { me: Me; onChange: () => void; onLogout: () => void; children: ReactNode }

const COLLAPSED = 'nkserv:menu-replie'
const VIEWS = [
  { title: "Vue d'ensemble", views: OVERVIEW },
  { title: 'Infrastructure', views: INFRASTRUCTURE },
]

const Brand = ({ collapsed }: { collapsed?: boolean }) => (
  <a href={href()} aria-label="nkserv, accueil" className="flex items-center gap-2 font-semibold tracking-tight">
    <span className="bg-primary text-primary-foreground grid size-8 flex-none place-items-center rounded-lg font-mono text-sm">
      nk
    </span>
    {!collapsed && 'nkserv'}
  </a>
)

/** L'en-tête et le menu entourent la page, qui défile seule dans son cadre. */
export function AppShell({ me, onChange, onLogout, children }: Props) {
  const { page, params } = useRoute()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED) === 'oui')
  const [menuOpen, setMenuOpen] = useState(false)
  const logout = async () => {
    if (await runAction(() => api.post('/logout'))) onLogout()
  }
  const toggle = () => {
    localStorage.setItem(COLLAPSED, collapsed ? 'non' : 'oui')
    setCollapsed(!collapsed)
  }
  const group = VIEWS.find(({ views }) => views.some((view) => view.page === page))
  const wide = page === 'projet' || page === 'service'
  return (
    <div className="bg-sidebar text-foreground flex h-dvh flex-col overflow-hidden">
      {me.actor && <ActingBanner me={me} />}
      <header className="flex h-14 flex-none items-center gap-3 px-4 md:pr-6">
        <button
          type="button"
          aria-label="Ouvrir le menu"
          onClick={() => setMenuOpen(true)}
          className="text-muted-foreground hover:bg-sidebar-accent hover:text-foreground flex size-8 flex-none items-center justify-center rounded-lg md:hidden"
        >
          <Menu className="size-4" />
        </button>
        <div className={collapsed ? 'flex-none max-md:hidden' : 'w-56 flex-none max-md:hidden'}>
          <Brand collapsed={collapsed} />
        </div>
        <ScopeBar />
        <HeaderTarget />
        <span className="flex-1" />
        <CommandMenu role={me.role} />
        <ServerClock />
        <NotificationsMenu me={me} onChange={onChange} />
      </header>
      <div className="flex min-h-0 flex-1">
        <aside
          aria-label="Menu"
          className={`flex flex-none flex-col overflow-hidden transition-[width] duration-250 max-md:hidden ${collapsed ? 'w-16' : 'w-64'}`}
        >
          <AppSidebar me={me} onLogout={logout} collapsed={collapsed} onToggle={toggle} />
        </aside>
        {/* La clé ramène le défilement en haut quand on change de page. */}
        <main
          key={wide ? 'projet' : page + params.join('/')}
          className="bg-background relative min-w-0 flex-1 overflow-y-auto border-t md:rounded-tl-xl md:border-l"
        >
          <div
            className={
              wide
                ? 'flex h-full w-full flex-col'
                : 'mx-auto flex min-h-full w-full max-w-[1200px] flex-col gap-5 px-4 pt-6 pb-10 sm:px-6'
            }
          >
            {me.status === 'suspended' && (
              <Alert variant="destructive">
                <Ban />
                <AlertTitle>Compte suspendu</AlertTitle>
                <AlertDescription>
                  {me.suspendReason}. Vos applications sont arrêtées et vos données sont conservées.
                </AlertDescription>
              </Alert>
            )}
            {me.subscription === 'grace' && (
              <Alert variant="destructive">
                <CalendarClock />
                <AlertTitle>Abonnement terminé</AlertTitle>
                <AlertDescription>
                  Vos applications s’arrêteront bientôt. <a href={href('abonnement')}>Renouveler l’abonnement</a>.
                </AlertDescription>
              </Alert>
            )}
            {group && (
              <TabBar
                label={group.title}
                active={page}
                tabs={group.views.map((view) => ({ key: view.page, label: view.label, href: href(view.page) }))}
              />
            )}
            {children}
          </div>
        </main>
      </div>
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="bg-sidebar gap-0">
          <SheetTitle className="p-4">
            <Brand />
          </SheetTitle>
          <AppSidebar me={me} onLogout={logout} onNavigate={() => setMenuOpen(false)} />
        </SheetContent>
      </Sheet>
    </div>
  )
}
