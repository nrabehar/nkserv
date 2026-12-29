import { Ban, CalendarClock } from 'lucide-react'
import type { ReactNode } from 'react'
import { api } from '@/api/client'
import type { Me } from '@/api/types'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Separator } from '@/components/ui/separator'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { href, useRoute } from '@/hooks/useRoute'
import { runAction } from '@/lib/feedback'
import { AppSidebar } from './AppSidebar.tsx'
import { CommandMenu } from './CommandMenu.tsx'
import { NotificationsMenu } from './NotificationsMenu.tsx'
import { ScopeBar } from './ScopeBar.tsx'

type Props = { me: Me; onChange: () => void; onLogout: () => void; children: ReactNode }

export function AppShell({ me, onChange, onLogout, children }: Props) {
  const { page, params } = useRoute()
  const logout = async () => {
    if (await runAction(() => api.post('/logout'))) onLogout()
  }
  return (
    <SidebarProvider className="h-svh overflow-hidden">
      <AppSidebar me={me} onLogout={logout} />
      <SidebarInset className="min-h-0 min-w-0 overflow-hidden">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger aria-label="Afficher ou masquer le menu" />
          <Separator orientation="vertical" className="h-5 data-vertical:self-center" />
          <ScopeBar />
          <div className="ml-auto flex items-center gap-2">
            <CommandMenu role={me.role} />
            <NotificationsMenu me={me} onChange={onChange} />
          </div>
        </header>
        {/* La clé ramène le défilement en haut quand on change de page. */}
        <div key={page + params.join('/')} className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex min-h-full w-full max-w-[120rem] flex-col gap-6 p-4 md:p-6 lg:p-8">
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
            {children}
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
