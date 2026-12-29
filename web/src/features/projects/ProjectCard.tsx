import { Unplug } from 'lucide-react'
import type { Project } from '@/api/types'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Card, CardContent } from '@/components/ui/card'
import { href } from '@/hooks/useRoute'
import { formatMb } from '@/lib/format'
import { countStates } from './states.ts'

const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`

export function ProjectCard({ project }: { project: Project }) {
  const { services, environments } = project
  const reserved = services
    .filter((service) => service.desired === 'running')
    .reduce((total, service) => total + service.memoryMb * service.replicas, 0)
  return (
    <Card className="hover:ring-foreground/30 relative min-w-0 transition-shadow">
      <CardContent className="grid gap-4">
        <div className="min-w-0">
          <h2 className="truncate font-semibold">
            {/* Le lien couvre toute la carte. */}
            <a href={href('projet', project.id)} className="after:absolute after:inset-0">
              {project.name}
            </a>
          </h2>
          <p className="text-muted-foreground truncate text-xs">
            {project.owner ? `Partagé par ${project.owner}` : environments.map((environment) => environment.name).join(', ')}
          </p>
        </div>
        <div className="flex min-h-5 flex-wrap items-center gap-x-4 gap-y-1">
          {services.length === 0 && <span className="text-muted-foreground text-sm">Aucun service</span>}
          {countStates(services).map(([state, count]) => (
            <span key={state} className="flex items-center gap-1.5">
              <span className="text-sm font-medium tabular-nums">{count}</span>
              <StatusBadge status={state} className="text-xs" />
            </span>
          ))}
          {!project.online && (
            <span className="text-destructive flex items-center gap-1 text-xs">
              <Unplug className="size-3.5" /> Serveur {project.server} injoignable
            </span>
          )}
        </div>
        <div className="text-muted-foreground flex flex-wrap items-center gap-2 border-t pt-3 text-xs">
          <span>{plural(services.length, 'service')}</span>
          <span className="tabular-nums">{formatMb(reserved)} réservés</span>
          <span className="ml-auto flex flex-wrap gap-1">
            {project.tags.map((tag) => (
              <span key={tag} className="rounded-full border px-2 py-0.5">
                {tag}
              </span>
            ))}
          </span>
        </div>
      </CardContent>
    </Card>
  )
}
