import { Layers } from 'lucide-react'
import { byText, choicesOf, ListView } from '@/components/common/ListView'
import { CreateServiceMenu } from '@/features/new-service/CreateServiceMenu'
import { EnvironmentActions } from './EnvironmentActions.tsx'
import type { ViewProps } from './ProjectPage.tsx'
import { ServiceCard } from './ServiceCard.tsx'

const KINDS: Record<string, string> = { git: 'Application Git', image: 'Image', compose: 'Compose', database: 'Base de données' }

/** Ce qui tourne dans l'environnement choisi. */
export function ServicesView({ project, environment, reload }: ViewProps) {
  const services = project.services.filter((service) => service.environmentId === environment.id)
  const owner = project.role === 'owner'
  const add = owner && <CreateServiceMenu environmentId={environment.id} />
  return (
    <ListView
      bare
      items={services}
      itemKey={(service) => service.id}
      search={(service) => `${service.name} ${service.url ?? ''} ${service.config.url ?? ''} ${service.config.image ?? ''}`}
      empty={{
        icon: Layers,
        title: `Rien dans ${environment.name}`,
        description: owner ? 'Ajoutez une application, une base ou un fichier Compose.' : 'Aucun service pour le moment.',
        children: add,
      }}
      actions={
        services.length > 0 &&
        project.role !== 'viewer' && (
          <>
            <EnvironmentActions environment={environment.name} services={services} reload={reload} />
            {add}
          </>
        )
      }
      filters={[
        {
          label: 'Type',
          options: choicesOf(
            services,
            (service) => service.kind,
            (kind) => KINDS[kind] ?? kind,
          ),
          match: (service, value) => service.kind === value,
        },
        {
          label: 'État',
          options: choicesOf(services, (service) => service.state),
          match: (service, value) => service.state === value,
        },
      ]}
      sorts={[
        { label: 'Par nom', compare: byText((service) => service.name) },
        { label: 'Mémoire la plus haute', compare: (a, b) => b.now.memoryMb - a.now.memoryMb },
      ]}
    >
      {(shown) => (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {shown.map((service) => (
            <ServiceCard key={service.id} service={service} />
          ))}
        </div>
      )}
    </ListView>
  )
}
