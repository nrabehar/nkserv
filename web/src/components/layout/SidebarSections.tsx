import { ArrowLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Me, ServiceDetail } from '@/api/types'
import { StatusBadge } from '@/components/common/StatusBadge'
import { useSidebar } from '@/components/ui/sidebar'
import { ADMIN_SECTIONS } from '@/features/admin/sections'
import { usePendingPayments } from '@/features/admin/useAdminPayments'
import { useUpdate } from '@/features/admin/useUpdate'
import { PROJECT_SECTIONS } from '@/features/project/sections'
import { allows, SERVICE_SECTIONS } from '@/features/service/sections'
import { useResource } from '@/hooks/useResource'
import { href, useRoute } from '@/hooks/useRoute'
import { navigation } from './navigation.ts'
import { NavList } from './NavList.tsx'
import { useScope } from './useScope.ts'

/** Le menu suit le périmètre : la plateforme, un projet, un service ou l'administration. */
export function SidebarSections({ me }: { me: Me }) {
  const { page, params } = useRoute()
  const update = useUpdate(me.role === 'admin')
  const waiting = usePendingPayments(me.role === 'admin')
  const badges: Record<string, string | undefined> = {
    'mises-a-jour': update?.available ? '1' : undefined,
    paiements: waiting ? String(waiting) : undefined,
  }
  const total = (update?.available ? 1 : 0) + waiting
  if (page === 'service' && params[0]) return <ServiceMenu id={params[0]} tab={params[1] ?? ''} />
  if (page === 'projet' && params[0]) return <ProjectMenu />
  if (page === 'admin' && me.role === 'admin')
    return (
      <>
        <Back to={href('projets')} label="Retour aux projets" title="Administration" />
        <NavList
          links={ADMIN_SECTIONS.map((section) => ({
            label: section.label,
            icon: section.icon,
            href: href('admin', section.slug),
            active: (params[0] ?? '') === section.slug,
            badge: badges[section.slug],
          }))}
        />
      </>
    )
  return navigation(me.role).map((group) => (
    <NavList
      key={group.label}
      label={group.label}
      links={group.items.map((item) => ({
        label: item.label,
        icon: item.icon,
        href: href(item.to),
        active: page === item.to || !!item.also?.includes(page),
        badge: item.to === 'admin' && total ? String(total) : undefined,
      }))}
    />
  ))
}

function ProjectMenu() {
  const { params } = useRoute()
  const { project, environment } = useScope()
  return (
    <>
      <Back to={href('projets')} label="Tous les projets" title={project?.name ?? '…'} />
      {project && environment && (
        <NavList
          links={PROJECT_SECTIONS.filter((section) => !section.owner || project.role === 'owner').map((section) => ({
            label: section.label,
            icon: section.icon,
            href: href('projet', project.id, environment.id, section.slug),
            active: (params[2] ?? '') === section.slug,
          }))}
        />
      )}
    </>
  )
}

function ServiceMenu({ id, tab }: { id: string; tab: string }) {
  const { data: service } = useResource<ServiceDetail>(`/services/${id}`, 3000)
  const { project, environment } = useScope()
  return (
    <>
      <Back
        to={project && environment ? href('projet', project.id, environment.id) : href('projets')}
        label={environment ? `${project!.name}, ${environment.name}` : 'Projets'}
        title={service?.name ?? '…'}
      >
        {service && <StatusBadge status={service.state} className="text-xs" />}
      </Back>
      {service &&
        SERVICE_SECTIONS.map((group) => (
          <NavList
            key={group.label}
            label={group.label}
            links={group.sections
              .filter((section) => allows(service, section))
              .map((section) => ({
                label: section.label,
                icon: section.icon,
                href: href('service', id, section.slug),
                active: tab === section.slug,
              }))}
          />
        ))}
    </>
  )
}

type BackProps = { to: string; label: string; title: string; children?: ReactNode }

function Back({ to, label, title, children }: BackProps) {
  const { setOpenMobile } = useSidebar()
  return (
    <div className="grid gap-2 px-4 pt-1">
      <a
        href={to}
        onClick={() => setOpenMobile(false)}
        className="text-muted-foreground hover:text-foreground flex items-center gap-1.5 text-xs"
      >
        <ArrowLeft className="size-3.5 shrink-0" /> <span className="truncate">{label}</span>
      </a>
      <div className="grid gap-0.5 border-b pb-3">
        <span className="truncate font-semibold tracking-tight">{title}</span>
        {children}
      </div>
    </div>
  )
}
