import { ChevronsUpDown, Plus } from 'lucide-react'
import type { Project } from '@/api/types'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useResource } from '@/hooks/useResource'
import { href, navigate, useRoute } from '@/hooks/useRoute'
import { useScope } from './useScope.ts'

type Choice = { id: string; label: string; go: () => void }
type Extra = { label: string; go: () => void }

/** Le chemin dans l'en-tête : projet, environnement, service. Chaque étage se change sur place. */
export function ScopeBar() {
  const { data: projects } = useResource<Project[]>('/projects')
  const { params, page } = useRoute()
  const { project, environment, service } = useScope()
  if (!project || !environment) return null
  const section = page === 'projet' ? (params[2] ?? '') : ''
  const services = project.services.filter((entry) => entry.environmentId === environment.id)
  const open = (projectId: string, environmentId: string) =>
    navigate('projet', projectId, section ? environmentId : environmentId === projectId ? '' : environmentId, section)
  return (
    <nav aria-label="Emplacement" className="flex min-w-0 items-center gap-1 text-sm">
      <Level
        label="Projet"
        current={project.name}
        link={href('projet', project.id)}
        choices={(projects ?? []).map((p) => ({ id: p.id, label: p.name, go: () => open(p.id, p.id) }))}
        extra={{ label: 'Tous les projets', go: () => navigate('projets') }}
      />
      <Slash />
      <Level
        label="Environnement"
        current={environment.name}
        link={href('projet', project.id, environment.id)}
        choices={project.environments.map((e) => ({ id: e.id, label: e.name, go: () => open(project.id, e.id) }))}
        extra={
          project.role === 'owner'
            ? { label: 'Gérer les environnements', go: () => navigate('projet', project.id, environment.id, 'reglages') }
            : undefined
        }
      />
      {service && (
        <>
          <Slash />
          <Level
            label="Service"
            current={service.name}
            link={href('service', service.id)}
            choices={services.map((s) => ({ id: s.id, label: s.name, go: () => navigate('service', s.id, params[1] ?? '') }))}
          />
        </>
      )}
    </nav>
  )
}

const Slash = () => (
  <span aria-hidden className="text-muted-foreground/50">
    /
  </span>
)

type LevelProps = { label: string; current: string; link: string; choices: Choice[]; extra?: Extra }

function Level({ label, current, link, choices, extra }: LevelProps) {
  return (
    <span className="flex min-w-0 items-center">
      <a href={link} className="hover:bg-muted truncate rounded-md px-1.5 py-1 font-medium">
        {current}
      </a>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Changer de ${label.toLowerCase()}`}
          className="text-muted-foreground hover:bg-muted rounded-md p-1"
        >
          <ChevronsUpDown className="size-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-80 w-56 overflow-y-auto">
          {choices.map((choice) => (
            <DropdownMenuItem key={choice.id} onClick={choice.go}>
              <span className={choice.label === current ? 'truncate font-semibold' : 'truncate'}>{choice.label}</span>
            </DropdownMenuItem>
          ))}
          {extra && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={extra.go}>
                <Plus /> {extra.label}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  )
}
