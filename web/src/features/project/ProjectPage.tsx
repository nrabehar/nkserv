import { FolderX } from 'lucide-react'
import type { Environment, Me, Project } from '@/api/types'
import { EmptyState } from '@/components/common/EmptyState'
import { Loading } from '@/components/common/Loading'
import { TabBar } from '@/components/common/Tabs'
import { href } from '@/hooks/useRoute'
import { useResource } from '@/hooks/useResource'
import { PROJECT_SECTIONS } from './sections.ts'
import { DeploymentsView } from './DeploymentsView.tsx'
import { ServicesView } from './ServicesView.tsx'
import { SettingsView } from './SettingsView.tsx'
import { VariablesView } from './VariablesView.tsx'

export type ViewProps = { project: Project; environment: Environment; me: Me; reload: () => Promise<void> }

type Props = { me: Me; id: string; environmentId?: string; section?: string }

export function ProjectPage({ me, id, environmentId, section = '' }: Props) {
  const { data: projects, error, reload } = useResource<Project[]>('/projects', 4000)
  if (!projects) return <Loading error={error} onRetry={reload} />
  const project = projects.find((entry) => entry.id === id)
  if (!project) return <EmptyState icon={FolderX} title="Projet introuvable" description="Il a été supprimé ou retiré." />
  // La production vient en premier dans la liste.
  const environment = project.environments.find((entry) => entry.id === environmentId) ?? project.environments[0]!
  const sections = PROJECT_SECTIONS.filter((entry) => !entry.owner || project.role === 'owner')
  const active = sections.find((entry) => entry.slug === section) ?? sections[0]!
  const props = { project, environment, me, reload }
  return (
    <>
      <h1 className="sr-only">{project.name}</h1>
      <TabBar
        label="Projet"
        active={active.slug}
        tabs={sections.map(({ slug, label }) => ({ key: slug, label, href: href('projet', project.id, environment.id, slug) }))}
      />
      {active.slug === '' && (
        <div className="border-border bg-muted flex flex-1 flex-col rounded-xl border p-1.5 sm:p-2.5">
          <div className="bg-background flex flex-1 flex-col rounded-lg p-4 sm:p-6">
            <ServicesView {...props} />
          </div>
        </div>
      )}
      {active.slug === 'variables' && <VariablesView key={environment.id} {...props} />}
      {active.slug === 'deploiements' && <DeploymentsView {...props} />}
      {active.slug === 'reglages' && <SettingsView {...props} />}
    </>
  )
}
