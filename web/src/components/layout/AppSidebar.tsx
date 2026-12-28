import { ChevronsUpDown, CreditCard, LayoutGrid, LogOut, Monitor, Moon, Settings, ShieldCheck, Sun } from 'lucide-react'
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
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar'
import { href } from '@/hooks/useRoute'
import { type Theme, setTheme, useTheme } from '@/hooks/useTheme'
import { formatMoney } from '@/lib/format'

/** Les pages qui appartiennent à « Projets ». */
const PROJECT_PAGES = ['', 'service', 'nouveau']

type Props = { me: Me; page: string; onLogout: () => void }

export function AppSidebar({ me, page, onLogout }: Props) {
  const { setOpenMobile } = useSidebar()
  const items = [
    { label: 'Projets', icon: LayoutGrid, to: '', active: PROJECT_PAGES.includes(page) },
    { label: 'Facturation', icon: CreditCard, to: 'facturation', active: page === 'facturation' },
    { label: 'Compte', icon: Settings, to: 'compte', active: page === 'compte' },
    ...(me.role === 'admin' ? [{ label: 'Administration', icon: ShieldCheck, to: 'admin', active: page === 'admin' }] : []),
  ]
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
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) => (
                <SidebarMenuItem key={item.label}>
                  <SidebarMenuButton
                    isActive={item.active}
                    className="h-9"
                    render={
                      <a
                        href={href(item.to)}
                        aria-current={item.active ? 'page' : undefined}
                        onClick={() => setOpenMobile(false)}
                      />
                    }
                  >
                    <item.icon />
                    <span>{item.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        {me.billed && (
          <a href={href('facturation')} className="hover:bg-sidebar-accent grid gap-0.5 rounded-lg border p-3">
            <span className="text-muted-foreground text-xs">Solde, offre {me.plan}</span>
            <span className="text-lg font-semibold tabular-nums">{formatMoney(me.balance)}</span>
          </a>
        )}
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
