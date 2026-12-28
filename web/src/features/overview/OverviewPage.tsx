import { FolderPlus, Plus, Search, SearchX } from 'lucide-react'
import { useState } from 'react'
import type { Me, Project } from '@/api/types'
import { EmptyState } from '@/components/common/EmptyState'
import { Loading } from '@/components/common/Loading'
import { PageHeader } from '@/components/common/PageHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useResource } from '@/hooks/useResource'
import { href } from '@/hooks/useRoute'
import { NewProjectDialog } from './NewProjectDialog.tsx'
import { ProjectSection } from './ProjectSection.tsx'
import { ResourceSummary } from './ResourceSummary.tsx'

function filterProjects(projects: Project[], query: string): Project[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return projects
  return projects
    .map((project) =>
      project.name.includes(needle) ? project : { ...project, services: project.services.filter((s) => s.name.includes(needle)) },
    )
    .filter((project) => project.services.length || project.name.includes(needle))
}

export function OverviewPage({ me }: { me: Me }) {
  const { data: projects, error, reload } = useResource<Project[]>('/projects', 4000)
  const [query, setQuery] = useState('')
  if (!projects) return <Loading error={error} onRetry={reload} />
  const shown = filterProjects(projects, query)
  return (
    <>
      <PageHeader
        title="Projets"
        description="Vos services et la place qu'ils prennent dans votre offre."
        actions={
          <>
            <NewProjectDialog onCreated={reload} />
            {projects.length > 0 && (
              <Button render={<a href={href('nouveau')} />} nativeButton={false}>
                <Plus /> Nouveau service
              </Button>
            )}
          </>
        }
      />
      <ResourceSummary me={me} projects={projects} />
      {projects.length === 0 ? (
        <EmptyState
          icon={FolderPlus}
          title="Créez votre premier projet"
          description="Un projet regroupe les services qui travaillent ensemble, par exemple un site et sa base de données."
        >
          <NewProjectDialog onCreated={reload} />
        </EmptyState>
      ) : (
        <>
          <div className="relative max-w-sm">
            <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
            <Input
              aria-label="Filtrer les projets et services"
              placeholder="Filtrer par nom"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-9 pl-9"
            />
          </div>
          {shown.map((project) => (
            <ProjectSection key={project.id} project={project} onChange={reload} />
          ))}
          {!shown.length && (
            <EmptyState icon={SearchX} title="Aucun résultat" description={`Aucun projet ou service ne contient « ${query} ».`} />
          )}
        </>
      )}
    </>
  )
}
