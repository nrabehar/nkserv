import type { LucideIcon } from 'lucide-react'
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar'

export type Link = { label: string; icon: LucideIcon; href: string; active: boolean; badge?: string }

export function NavList({ label, links }: { label?: string; links: Link[] }) {
  const { setOpenMobile } = useSidebar()
  return (
    <SidebarGroup>
      {label && <SidebarGroupLabel>{label}</SidebarGroupLabel>}
      <SidebarGroupContent>
        <SidebarMenu>
          {links.map((link) => (
            <SidebarMenuItem key={link.href}>
              <SidebarMenuButton
                isActive={link.active}
                className="h-9"
                render={
                  <a href={link.href} aria-current={link.active ? 'page' : undefined} onClick={() => setOpenMobile(false)} />
                }
              >
                <link.icon />
                <span>{link.label}</span>
                {link.badge && (
                  <span className="bg-primary text-primary-foreground ml-auto rounded-full px-1.5 text-xs">{link.badge}</span>
                )}
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
