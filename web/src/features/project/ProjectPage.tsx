import { FolderX } from 'lucide-react'
import type { Environment, Me, Project } from '@/api/types'
import { EmptyState } from '@/components/common/EmptyState'
import { Loading } from '@/components/common/Loading'
import { PageHeader } from '@/components/common/PageHeader'
import { SectionSwitch } from '@/components/layout/SectionSwitch'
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
      <PageHeader title={active.slug ? active.label : project.name} />
      <SectionSwitch label={active.label} icon={active.icon} />
      {active.slug === '' && <ServicesView {...props} />}
      {active.slug === 'variables' && <VariablesView key={environment.id} {...props} />}
      {active.slug === 'deploiements' && <DeploymentsView {...props} />}
      {active.slug === 'reglages' && <SettingsView {...props} />}
    </>
  )
}
