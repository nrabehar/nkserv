import { FolderPlus } from 'lucide-react'
import type { Project } from '@/api/types'
import { byText, ListView } from '@/components/common/ListView'
import { Loading } from '@/components/common/Loading'
import { PageHeader } from '@/components/common/PageHeader'
import { useResource } from '@/hooks/useResource'
import { NewProjectDialog } from './NewProjectDialog.tsx'
import { ProjectCard } from './ProjectCard.tsx'

/** Où est mon travail ? Une carte par projet ; le détail est dans le projet. */
export function ProjectsPage() {
  const { data: projects, error, reload } = useResource<Project[]>('/projects', 4000)
  if (!projects) return <Loading error={error} onRetry={reload} />
  const tags = [...new Set(projects.flatMap((project) => project.tags))].sort()
  const taken = projects.filter((project) => !project.owner).map((project) => project.name)
  return (
    <>
      <PageHeader title="Projets" />
      <ListView
        bare
        items={projects}
        itemKey={(project) => project.id}
        search={(project) => [project.name, ...project.services.map((service) => service.name)].join(' ')}
        empty={{
          icon: FolderPlus,
          title: 'Créez votre premier projet',
          children: <NewProjectDialog taken={taken} onCreated={reload} />,
        }}
        actions={projects.length > 0 && <NewProjectDialog taken={taken} onCreated={reload} />}
        filters={[
          {
            label: 'Étiquette',
            options: tags.map((tag) => ({ value: tag, label: tag })),
            match: (project, value) => project.tags.includes(value),
          },
          {
            label: 'Accès',
            options: [
              { value: 'mine', label: 'Mes projets' },
              { value: 'shared', label: 'Partagés avec moi' },
            ],
            match: (project, value) => !!project.owner === (value === 'shared'),
          },
        ]}
        sorts={[
          { label: 'Par nom', compare: byText((project) => project.name) },
          { label: 'Le plus de services', compare: (a, b) => b.services.length - a.services.length },
        ]}
      >
        {(shown) => (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {shown.map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </div>
        )}
      </ListView>
    </>
  )
}
