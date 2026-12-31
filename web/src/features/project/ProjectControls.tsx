import { cn } from 'cn'
import { KeyRound, LayoutGrid, MoreVertical, Rocket, SlidersHorizontal, Workflow } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { navigate } from '@/hooks/useRoute'

const KEY = 'nkserv:vue-projet'
export type ProjectLayout = 'canvas' | 'grid'
export const readLayout = (): ProjectLayout => {
  const saved = localStorage.getItem(KEY)
  // Sur un téléphone, le tableau entier serait illisible.
  return saved === 'grid' || (!saved && window.innerWidth < 640) ? 'grid' : 'canvas'
}
export const saveLayout = (layout: ProjectLayout) => localStorage.setItem(KEY, layout)

const VIEWS = [
  { id: 'canvas', label: 'Tableau', icon: Workflow },
  { id: 'grid', label: 'Grille', icon: LayoutGrid },
] as const

type Props = {
  projectId: string
  environmentId: string
  owner: boolean
  /** Absent hors de la liste des services. */
  layout?: ProjectLayout
  onLayout: (layout: ProjectLayout) => void
}

/** Dans l'en-tête : la façon de voir les services, et le reste du projet. */
export function ProjectControls({ projectId, environmentId, owner, layout, onLayout }: Props) {
  const go = (section: string) => () => navigate('projet', projectId, environmentId, section)
  return (
    <>
      <fieldset aria-label="Affichage des services" className="border-border flex flex-none gap-0.5 rounded-lg border p-0.5">
        {VIEWS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-label={label}
            title={label}
            aria-pressed={id === layout}
            onClick={() => onLayout(id)}
            className={cn(
              'text-muted-foreground hover:text-foreground flex size-7 items-center justify-center rounded-md transition-colors',
              id === layout && 'bg-accent text-foreground',
            )}
          >
            <Icon className="size-4" />
          </button>
        ))}
      </fieldset>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" size="icon-sm" aria-label="Menu du projet" />}>
          <MoreVertical />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          {owner && (
            <DropdownMenuItem onClick={go('variables')}>
              <KeyRound /> Variables partagées
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={go('deploiements')}>
            <Rocket /> Déploiements
          </DropdownMenuItem>
          <DropdownMenuItem onClick={go('reglages')}>
            <SlidersHorizontal /> Réglages du projet
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
