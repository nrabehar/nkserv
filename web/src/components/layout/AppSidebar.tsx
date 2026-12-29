import { ChevronsUpDown, LogOut, Monitor, Moon, Sun } from 'lucide-react'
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
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader } from '@/components/ui/sidebar'
import { href } from '@/hooks/useRoute'
import { type Theme, setTheme, useTheme } from '@/hooks/useTheme'
import { formatDay } from '@/lib/format'
import { SidebarSections } from './SidebarSections.tsx'

type Props = { me: Me; onLogout: () => void }

export function AppSidebar({ me, onLogout }: Props) {
  return (
    <Sidebar>
      <SidebarHeader>
        <a href={href()} className="flex items-center gap-2 px-2 py-1.5 font-semibold tracking-tight">
          <span className="bg-primary text-primary-foreground grid size-7 place-items-center rounded-md font-mono text-sm">
            nk
          </span>
          nkserv
        </a>
      </SidebarHeader>
      <SidebarContent>
        <SidebarSections me={me} />
      </SidebarContent>
      <SidebarFooter>
        <a href={href('abonnement')} className="hover:bg-sidebar-accent grid gap-0.5 rounded-lg border p-3">
          <span className="text-sm font-semibold">Offre {me.plan}</span>
          <span
            className={
              me.subscription === 'grace' || me.subscription === 'expired'
                ? 'text-destructive text-xs'
                : 'text-muted-foreground text-xs'
            }
          >
            {me.paidUntil
              ? `${me.subscription === 'active' ? 'Jusqu’au' : 'Terminé le'} ${formatDay(me.paidUntil)}`
              : 'Sans date de fin'}
          </span>
        </a>
        <UserMenu me={me} onLogout={onLogout} />
      </SidebarFooter>
    </Sidebar>
  )
}

function UserMenu({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const theme = useTheme()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="hover:bg-sidebar-accent flex w-full items-center gap-2 rounded-lg p-2 text-left text-sm">
        <span className="bg-muted grid size-7 shrink-0 place-items-center rounded-full text-xs font-medium uppercase">
          {me.email[0]}
        </span>
        <span className="min-w-0 flex-1 truncate">{me.email}</span>
        <ChevronsUpDown className="text-muted-foreground size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Apparence</DropdownMenuLabel>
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
