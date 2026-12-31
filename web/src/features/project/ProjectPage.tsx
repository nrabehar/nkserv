import { FolderX } from 'lucide-react'
import { useState } from 'react'
import type { Environment, Me, Project } from '@/api/types'
import { EmptyState } from '@/components/common/EmptyState'
import { Loading } from '@/components/common/Loading'
import { TabBar } from '@/components/common/Tabs'
import { HeaderSlot } from '@/components/layout/HeaderSlot'
import { CreateServiceMenu } from '@/features/new-service/CreateServiceMenu'
import { ServicePage } from '@/features/service/ServicePage'
import { useResource } from '@/hooks/useResource'
import { href, navigate, useRoute } from '@/hooks/useRoute'
import { Canvas } from './canvas/Canvas.tsx'
import { DeploymentsView } from './DeploymentsView.tsx'
import { EnvironmentActions } from './EnvironmentActions.tsx'
import { ProjectControls, type ProjectLayout, readLayout, saveLayout } from './ProjectControls.tsx'
import { PROJECT_SECTIONS } from './sections.ts'
import { readRatio, ServiceDrawer } from './ServiceDrawer.tsx'
import { ServicesView } from './ServicesView.tsx'
import { SettingsView } from './SettingsView.tsx'
import { VariablesView } from './VariablesView.tsx'

export type ViewProps = { project: Project; environment: Environment; me: Me; reload: () => Promise<void> }

const PADDED = 'flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 sm:px-[22px]'

/** Un projet et, s'il y en a un d'ouvert, son service : `projet/…` et `service/…` montrent le même écran. */
export function ProjectPage({ me }: { me: Me }) {
  const { page, params } = useRoute()
  const { data: projects, error, reload } = useResource<Project[]>('/projects', 4000)
  const [layout, setLayout] = useState(readLayout)
  const [ratio, setRatio] = useState(readRatio)
  const [first, second, third] = params
  const serviceId = page === 'service' ? first : undefined
  const project = projects?.find((entry) => (serviceId ? entry.services.some((s) => s.id === serviceId) : entry.id === first))
  const service = project?.services.find((entry) => entry.id === serviceId)
  const environmentId = service?.environmentId ?? second
  // La production vient en premier dans la liste.
  const environment = project?.environments.find((entry) => entry.id === environmentId) ?? project?.environments[0]
  if (!projects) return <Loading error={error} onRetry={reload} />
  if (!project || !environment)
    // Un service tout juste créé n'est pas encore dans la liste.
    return serviceId ? (
      <ServicePage key={serviceId} id={serviceId} tab={second} item={third} />
    ) : (
      <EmptyState icon={FolderX} title="Projet introuvable" description="Il a été supprimé ou retiré." />
    )

  const close = () => navigate('projet', project.id, environment.id)
  const owner = project.role === 'owner'
  const sections = PROJECT_SECTIONS.filter((entry) => !entry.owner || owner)
  const active = (service ? undefined : sections.find((entry) => entry.slug === third)) ?? sections[0]!
  const listing = active.slug === ''
  const props = { project, environment, me, reload }
  const services = project.services.filter((entry) => entry.environmentId === environment.id)
  const changeLayout = (next: ProjectLayout) => {
    saveLayout(next)
    setLayout(next)
    // La grille montre un service en pleine page : il cacherait la grille demandée.
    if (!listing || (next === 'grid' && service)) close()
  }
  const controls = (
    <ProjectControls
      projectId={project.id}
      environmentId={environment.id}
      owner={owner}
      layout={listing ? layout : undefined}
      onLayout={changeLayout}
    />
  )
  const opened = service && <ServicePage key={service.id} id={service.id} tab={second} item={third} />
  return (
    <>
      <HeaderSlot>
        <div className="flex items-center gap-2 max-sm:hidden">{controls}</div>
      </HeaderSlot>
      {!service && <div className="flex flex-none items-center justify-end gap-2 border-b px-4 py-2 sm:hidden">{controls}</div>}
      {!service && <h1 className="sr-only">{project.name}</h1>}
      {listing && layout === 'canvas' && (
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <Canvas
            key={environment.id}
            services={services}
            environmentId={environment.id}
            access={project.role}
            selectedId={service?.id}
            covered={service ? ratio : 0}
            reload={reload}
            onOpen={(id, tab) => (id ? navigate('service', id, tab ?? '') : close())}
          />
          {services.length > 0 && !service && project.role !== 'viewer' && (
            <div className="absolute top-5 right-6 flex items-center gap-2 max-sm:right-4">
              <EnvironmentActions environment={environment.name} services={services} reload={reload} />
              {owner && <CreateServiceMenu environmentId={environment.id} />}
            </div>
          )}
          {opened && (
            <ServiceDrawer ratio={ratio} onRatio={setRatio} onClose={close}>
              {opened}
            </ServiceDrawer>
          )}
        </div>
      )}
      {listing &&
        layout === 'grid' &&
        (opened ?? (
          <div className={PADDED}>
            <ServicesView {...props} />
          </div>
        ))}
      {!listing && (
        <div className={PADDED}>
          <TabBar
            label="Projet"
            active={active.slug}
            tabs={sections.map(({ slug, label }) => ({
              key: slug,
              label,
              href: href('projet', project.id, environment.id, slug),
            }))}
          />
          {active.slug === 'variables' && <VariablesView key={environment.id} {...props} />}
          {active.slug === 'deploiements' && <DeploymentsView {...props} />}
          {active.slug === 'reglages' && <SettingsView {...props} />}
        </div>
      )}
    </>
  )
}
