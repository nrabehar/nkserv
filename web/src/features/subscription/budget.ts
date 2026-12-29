import type { Me, Project } from '@/api/types'

type Segment = { label: string; value: number }

const MAX_NAMED = 4

/** La mémoire réservée par service, comme le serveur la compte : les services censés tourner. */
export function memorySegments(projects: Project[]): Segment[] {
  const running = projects
    .filter((project) => !project.owner)
    .flatMap((project) => project.services)
    .filter((service) => service.desired === 'running')
    .sort((a, b) => b.memoryMb * b.replicas - a.memoryMb * a.replicas)
  const named = running
    .slice(0, MAX_NAMED)
    .map((service) => ({ label: service.name, value: service.memoryMb * service.replicas }))
  const others = running.slice(MAX_NAMED).reduce((total, service) => total + service.memoryMb * service.replicas, 0)
  return others ? [...named, { label: 'Autres', value: others }] : named
}

export const diskSegments = ({ usage }: Me): Segment[] => [
  { label: 'Volumes', value: usage.volumes_mb },
  { label: 'Versions conservées', value: usage.images_mb },
  { label: 'Sauvegardes', value: usage.backups_mb },
]
