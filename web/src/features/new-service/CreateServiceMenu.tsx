import { AppWindow, Database, Layers, LayoutTemplate, Plus } from 'lucide-react'
import { useState } from 'react'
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
import { createService } from './create-service.ts'

const CHOICES = [
  { type: 'application', label: 'Application', icon: AppWindow, detail: 'Depuis un dépôt Git ou une image Docker' },
  { type: 'database', label: 'Base de données', icon: Database, detail: 'PostgreSQL, MySQL, MariaDB, MongoDB ou Redis' },
  { type: 'compose', label: 'Compose', icon: Layers, detail: 'Plusieurs conteneurs depuis un fichier Compose' },
  { type: 'template', label: 'Modèle', icon: LayoutTemplate, detail: 'Une application prête à l’emploi' },
] as const

export function CreateServiceMenu({ environmentId }: { environmentId: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <Plus /> Créer un service
      </Button>
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Créer un service"
        description="Ce qui tournera dans cet environnement"
      >
        <Command>
          <CommandInput placeholder="Que voulez-vous créer ?" />
          <CommandList className="max-h-[min(420px,60vh)]">
            <CommandEmpty>Aucun résultat.</CommandEmpty>
            <CommandGroup>
              {CHOICES.map(({ type, label, detail, icon: Icon }) => (
                <CommandItem
                  key={type}
                  value={`${label} ${detail}`}
                  className="gap-3 py-2.5!"
                  onSelect={() => {
                    setOpen(false)
                    createService({ type, environmentId })
                  }}
                >
                  <span className="border-input text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-md border">
                    <Icon className="size-4" />
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="font-medium">{label}</span>
                    <span className="text-muted-foreground truncate text-[13px]">{detail}</span>
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  )
}
