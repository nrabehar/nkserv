import { Unplug } from 'lucide-react'
import type { Project } from '@/api/types'
import { StatusBadge } from '@/components/common/StatusBadge'
import { href } from '@/hooks/useRoute'
import { formatMb } from '@/lib/format'
import { countStates } from './states.ts'

const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`

export function ProjectCard({ project }: { project: Project }) {
  const { services, environments, tags } = project
  const reserved = services
    .filter((service) => service.desired === 'running')
    .reduce((total, service) => total + service.memoryMb * service.replicas, 0)
  return (
    <article className="app-stack app-stack-hover relative flex min-w-0 flex-col">
      <div className="text-muted-foreground flex h-9 flex-none items-center gap-2 px-4 text-xs tracking-wide">
        <span className="truncate">
          {plural(services.length, 'service')} · {plural(environments.length, 'environnement')}
        </span>
        {project.owner && <span className="ml-auto truncate">Partagé par {project.owner}</span>}
      </div>
      <div className="app-sheet flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-center gap-3">
          <span className="border-input bg-muted flex size-10 flex-none items-center justify-center rounded-md border text-[15px] font-medium uppercase">
            {project.name.slice(0, 2)}
          </span>
          {/* Le lien couvre toute la carte. */}
          <a
            href={href('projet', project.id)}
            title={project.name}
            className="min-w-0 truncate text-base font-semibold tracking-[-0.01em] after:absolute after:inset-0"
          >
            {project.name}
          </a>
        </div>
        <div className="flex min-h-5 flex-wrap items-center gap-x-4 gap-y-1">
          {countStates(services).map(([state, count]) => (
            <span key={state} className="flex items-center gap-1.5 text-xs">
              {count} <StatusBadge status={state} className="text-xs" />
            </span>
          ))}
          {!project.online && (
            <span className="text-destructive flex items-center gap-1 text-xs">
              <Unplug className="size-3.5" /> Serveur {project.server} injoignable
            </span>
          )}
        </div>
        <div className="text-muted-foreground/75 mt-auto flex items-center justify-between gap-3 pt-3 text-xs">
          <span className="truncate">{formatMb(reserved)} réservés</span>
          <span className="flex-none truncate">{tags.join(', ')}</span>
        </div>
      </div>
    </article>
  )
}
