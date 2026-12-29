import type { Project } from '@/api/types'
import { useResource } from '@/hooks/useResource'
import { useRoute } from '@/hooks/useRoute'

/** Où l'on est, déduit de l'adresse : le projet, l'environnement et le service éventuel. */
export function useScope() {
  const { data: projects } = useResource<Project[]>('/projects')
  const { page, params } = useRoute()
  const [first, second] = params
  if (page === 'service') {
    for (const project of projects ?? []) {
      const service = project.services.find((entry) => entry.id === first)
      if (service) return { project, service, environment: project.environments.find((e) => e.id === service.environmentId) }
    }
  }
  if (page === 'projet') {
    const project = projects?.find((entry) => entry.id === first)
    return { project, environment: project?.environments.find((e) => e.id === second) ?? project?.environments[0] }
  }
  return {}
}
