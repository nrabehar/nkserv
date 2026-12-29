import { useState } from 'react'
import type { Project } from '@/api/types'
import { Combo } from '@/components/common/Combo'
import { Loading } from '@/components/common/Loading'
import { PageHeader } from '@/components/common/PageHeader'
import { createService } from '@/features/new-service/create-service'
import { TemplateGrid } from '@/features/new-service/TemplateGrid'
import { useResource } from '@/hooks/useResource'

/** Un clic ouvre la fenêtre de création : il ne reste qu'à nommer le service. */
export function CataloguePage() {
  const { data: projects, error, reload } = useResource<Project[]>('/projects')
  const [chosen, setChosen] = useState<string>()
  if (!projects) return <Loading error={error} onRetry={reload} />
  const own = projects.filter((project) => project.role === 'owner')
  const project = own.find((entry) => entry.id === chosen) ?? own[0]
  return (
    <>
      <PageHeader title="Catalogue" />
      <TemplateGrid
        onPick={(template) => createService({ type: 'template', template, projectId: project?.id })}
        actions={
          own.length > 1 && (
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground text-sm">Installer dans</span>
              <Combo
                aria-label="Projet où installer"
                className="w-52"
                value={project!.id}
                onChange={setChosen}
                options={own.map((entry) => ({ value: entry.id, label: entry.name }))}
              />
            </div>
          )
        }
      />
    </>
  )
}
