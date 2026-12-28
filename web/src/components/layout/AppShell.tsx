import { Ban } from 'lucide-react'
import type { ReactNode } from 'react'
import { api } from '@/api/client'
import type { Me } from '@/api/types'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Separator } from '@/components/ui/separator'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { runAction } from '@/lib/feedback'
import { AppSidebar } from './AppSidebar.tsx'
import { CommandMenu } from './CommandMenu.tsx'
import { NotificationsMenu } from './NotificationsMenu.tsx'

type Props = { me: Me; page: string; onChange: () => void; onLogout: () => void; children: ReactNode }

export function AppShell({ me, page, onChange, onLogout, children }: Props) {
  const logout = async () => {
    if (await runAction(() => api.post('/logout'))) onLogout()
  }
  return (
    <SidebarProvider>
      <AppSidebar me={me} page={page} onLogout={logout} />
      <SidebarInset className="min-w-0">
        <header className="bg-background/85 sticky top-0 z-10 flex h-14 items-center gap-2 border-b px-4 backdrop-blur">
          <SidebarTrigger aria-label="Afficher ou masquer le menu" />
          <Separator orientation="vertical" className="h-5 data-vertical:self-center" />
          <CommandMenu />
          <div className="ml-auto">
            <NotificationsMenu me={me} onChange={onChange} />
          </div>
        </header>
        <div className="mx-auto w-full max-w-6xl space-y-6 p-4 md:p-8">
          {me.status === 'suspended' && (
            <Alert variant="destructive">
              <Ban />
              <AlertTitle>Compte suspendu</AlertTitle>
              <AlertDescription>
                {me.suspendReason}. Vos applications sont arrêtées et vos données sont conservées.
              </AlertDescription>
            </Alert>
          )}
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
