import { Link } from 'lucide-react'
import type { Project, ServiceSummary } from '@/api/types'
import { ServiceIcon } from '@/components/common/ServiceIcon'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useResource } from '@/hooks/useResource'
import type { useServiceActions } from './useServiceActions.tsx'

type Target = Pick<ServiceSummary, 'id' | 'projectId' | 'environmentId' | 'kind'>
type LinkAction = ReturnType<typeof useServiceActions>['link']

const isApp = ({ kind }: Pick<ServiceSummary, 'kind'>) => kind === 'git' || kind === 'image'

/** Pour une base, les applications voisines ; pour une application, les bases voisines. */
function useNeighbours(service: Target) {
  const { data: projects } = useResource<Project[]>('/projects')
  const services = projects?.find((project) => project.id === service.projectId)?.services ?? []
  const wanted = service.kind === 'database' ? isApp : isApp(service) ? (other: Target) => other.kind === 'database' : () => false
  const own = services.find((other) => other.id === service.id)
  return services
    .filter((other) => other.id !== service.id && other.environmentId === service.environmentId && wanted(other))
    .map((other) => ({ ...other, linked: other.uses.includes(service.id) || !!own?.uses.includes(other.id) }))
}

/** Dans les menus : un clic relie, sans copier d'adresse ni de mot de passe. */
export function LinkMenuItems({ service, link }: { service: Target; link: LinkAction }) {
  return useNeighbours(service)
    .filter((other) => !other.linked)
    .slice(0, 6)
    .map((other) => (
      <DropdownMenuItem key={other.id} onClick={() => void link(service, other)}>
        <Link /> <span className="truncate">Relier à {other.name}</span>
      </DropdownMenuItem>
    ))
}

/** Dans une base : les applications qui s'en servent, et celles qu'on peut relier. */
export function LinkedApps({ service, link }: { service: Target; link: LinkAction }) {
  const apps = useNeighbours(service)
  if (!apps.length) return null
  return (
    <ul className="app-sheet divide-y">
      {apps.map((app) => (
        <li key={app.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
          <ServiceIcon service={app} className="size-4.5 flex-none" />
          <span className="min-w-0 flex-1 truncate font-medium">{app.name}</span>
          {app.linked ? (
            <span className="text-success text-xs">Reliée</span>
          ) : (
            <Button variant="outline" size="sm" onClick={() => void link(service, app)}>
              <Link /> Relier
            </Button>
          )}
        </li>
      ))}
    </ul>
  )
}
