import { Boxes } from 'lucide-react'
import type { Project } from '@/api/types'
import { byNumber, byText, choicesOf, ListView } from '@/components/common/ListView'
import { Loading } from '@/components/common/Loading'
import { PageHeader } from '@/components/common/PageHeader'
import { StatusBadge } from '@/components/common/StatusBadge'
import { useResource } from '@/hooks/useResource'
import { href } from '@/hooks/useRoute'
import { formatMb } from '@/lib/format'
import { KIND_LABELS } from '@/lib/labels'

/** Tous les services, tous projets confondus. */
export function ServicesPage() {
  const { data: projects, error, reload } = useResource<Project[]>('/projects', 4000)
  if (!projects) return <Loading error={error} onRetry={reload} />
  const services = projects.flatMap((project) => project.services.map((service) => ({ ...service, project: project.name })))
  return (
    <>
      <PageHeader title="Services" />
      <ListView
        items={services}
        itemKey={(service) => service.id}
        search={(service) => `${service.name} ${service.project} ${service.url ?? ''}`}
        empty={{ icon: Boxes, title: 'Aucun service', description: 'Créez-en un depuis un projet.' }}
        filters={[
          {
            label: 'État',
            options: choicesOf(services, (service) => service.state),
            match: (service, value) => service.state === value,
          },
          {
            label: 'Projet',
            options: choicesOf(services, (service) => service.project),
            match: (service, value) => service.project === value,
          },
        ]}
        columns={[
          {
            header: 'Service',
            sort: byText((service) => service.name),
            cell: (service) => (
              <a href={href('service', service.id)} className="font-semibold hover:underline">
                {service.name} <span className="text-muted-foreground/70 font-normal">· {service.project}</span>
              </a>
            ),
          },
          { header: 'Type', sort: byText((service) => service.kind), cell: (service) => KIND_LABELS[service.kind] },
          { header: 'État', sort: byText((service) => service.state), cell: (service) => <StatusBadge status={service.state} /> },
          {
            header: 'Adresse',
            className: 'max-lg:hidden',
            cell: (service) =>
              service.url && (
                <a href={service.url} target="_blank" rel="noreferrer" className="text-muted-foreground hover:underline">
                  {service.url.replace(/^https?:\/\//, '')}
                </a>
              ),
          },
          {
            header: 'Mémoire',
            sort: byNumber((service) => service.now.memoryMb),
            cell: (service) => formatMb(service.now.memoryMb),
          },
        ]}
      />
    </>
  )
}
