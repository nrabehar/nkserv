import { MoreHorizontal, Plus, Trash2, Unplug } from 'lucide-react'
import { api } from '@/api/client'
import type { Project } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { href } from '@/hooks/useRoute'
import { runAction } from '@/lib/feedback'
import { ServiceCard } from './ServiceCard.tsx'

export function ProjectSection({ project, onChange }: { project: Project; onChange: () => Promise<void> }) {
  const empty = !project.services.length
  const remove = async () => {
    const accepted = await confirm({
      title: `Supprimer le projet ${project.name} ?`,
      description: 'Ce projet est vide.',
      actionLabel: 'Supprimer',
      destructive: true,
    })
    if (accepted && (await runAction(() => api.delete(`/projects/${project.id}`), 'Projet supprimé'))) await onChange()
  }
  return (
    <section className="space-y-3" aria-label={`Projet ${project.name}`}>
      <div className="flex items-center gap-2">
        <h2 className="truncate text-base font-semibold">{project.name}</h2>
        <span className="text-muted-foreground text-xs">
          {project.services.length} service{project.services.length > 1 ? 's' : ''}
        </span>
        {!project.online && (
          <span className="text-destructive flex items-center gap-1 text-xs">
            <Unplug className="size-3.5" /> Serveur {project.server} injoignable
          </span>
        )}
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="sm" render={<a href={href('nouveau', project.id)} />} nativeButton={false}>
            <Plus /> Ajouter un service
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon-sm" aria-label={`Actions du projet ${project.name}`} />}
            >
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuItem variant="destructive" disabled={!empty} onClick={remove}>
                <Trash2 /> {empty ? 'Supprimer le projet' : 'Supprimer les services avant'}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {empty ? (
        <a
          href={href('nouveau', project.id)}
          className="text-muted-foreground hover:border-foreground/30 hover:text-foreground flex items-center justify-center gap-2 rounded-xl border border-dashed p-6 text-sm"
        >
          <Plus className="size-4" /> Déployer le premier service de ce projet
        </a>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {project.services.map((service) => (
            <ServiceCard key={service.id} service={service} />
          ))}
        </div>
      )}
    </section>
  )
}
