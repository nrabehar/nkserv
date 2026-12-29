import { Box, LayoutGrid, Plus, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Me, Project } from '@/api/types'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { createService } from '@/features/new-service/create-service'
import { navigate } from '@/hooks/useRoute'
import { useResource } from '@/hooks/useResource'
import { navigation } from './navigation.ts'

/** Aller à n'importe quel service ou page au clavier. */
export function CommandMenu({ role }: { role: Me['role'] }) {
  const [open, setOpen] = useState(false)
  const { data: projects } = useResource<Project[]>('/projects')
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)) return
      event.preventDefault()
      setOpen((current) => !current)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const go = (...route: string[]) => {
    setOpen(false)
    navigate(...route)
  }
  return (
    <>
      <Button
        variant="outline"
        className="text-muted-foreground justify-start gap-2 sm:w-56"
        onClick={() => setOpen(true)}
        aria-label="Rechercher"
      >
        <Search />
        <span className="hidden sm:inline">Rechercher</span>
        <kbd className="bg-muted ml-auto hidden rounded border px-1.5 font-mono text-[10px] sm:inline">Ctrl K</kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Rechercher" description="Aller à un service ou une page">
        <Command>
          <CommandInput placeholder="Service, projet ou page" />
          <CommandList>
            <CommandEmpty>Aucun résultat.</CommandEmpty>
            <CommandGroup heading="Projets">
              {projects?.map((project) => (
                <CommandItem key={project.id} value={`${project.name} ${project.id}`} onSelect={() => go('projet', project.id)}>
                  <LayoutGrid /> {project.name}
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandGroup heading="Services">
              {projects?.flatMap((project) =>
                project.services.map((service) => (
                  <CommandItem
                    key={service.id}
                    value={`${project.name} ${service.name} ${service.id}`}
                    onSelect={() => go('service', service.id)}
                  >
                    <Box /> {service.name}{' '}
                    <span className="text-muted-foreground">
                      {project.name}, {project.environments.find((e) => e.id === service.environmentId)?.name}
                    </span>
                  </CommandItem>
                )),
              )}
            </CommandGroup>
            <CommandGroup heading="Aller à">
              {(
                [
                  ['application', 'Créer une application'],
                  ['database', 'Créer une base de données'],
                  ['template', 'Créer depuis un modèle'],
                ] as const
              ).map(([type, label]) => (
                <CommandItem
                  key={type}
                  onSelect={() => {
                    setOpen(false)
                    createService({ type })
                  }}
                >
                  <Plus /> {label}
                </CommandItem>
              ))}
              {navigation(role)
                .flatMap((group) => group.items)
                .map((item) => (
                  <CommandItem key={item.to} onSelect={() => go(item.to)}>
                    <item.icon /> {item.label}
                  </CommandItem>
                ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  )
}
