import { TriangleAlert } from 'lucide-react'
import type { Project } from '@/api/types'
import { Panel } from '@/components/common/Panel'
import { StatusBadge } from '@/components/common/StatusBadge'
import { href } from '@/hooks/useRoute'

const BROKEN = ['redémarre en boucle', 'serveur injoignable', 'inconnu']

/** Ce qui demande une action : rien ne s'affiche quand tout va bien. */
export function Attention({ projects }: { projects: Project[] }) {
  const entries = projects.flatMap((project) =>
    project.services
      .filter((service) => BROKEN.includes(service.state) || service.lastDeployment?.status === 'failed')
      .map((service) => ({ project, service })),
  )
  if (!entries.length) return null
  return (
    <Panel title="À regarder" tone="danger">
      <ul className="divide-y">
        {entries.map(({ project, service }) => (
          <li key={service.id}>
            <a href={href('service', service.id)} className="hover:bg-muted/50 flex flex-wrap items-center gap-3 py-2 text-sm">
              <TriangleAlert className="text-destructive size-4" />
              <span className="font-medium">{service.name}</span>
              <span className="text-muted-foreground min-w-0 flex-1 truncate">
                {service.lastDeployment?.status === 'failed' ? service.lastDeployment.error : project.name}
              </span>
              <StatusBadge status={service.state} />
            </a>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
