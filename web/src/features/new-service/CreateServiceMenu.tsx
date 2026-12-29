import { Database, Layers, Package, Plus, SquareCode } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { createService } from './create-service.ts'

const CHOICES = [
  { type: 'application', label: 'Application', icon: SquareCode },
  { type: 'database', label: 'Base de données', icon: Database },
  { type: 'compose', label: 'Compose', icon: Layers },
  { type: 'template', label: 'Modèle', icon: Package },
] as const

export function CreateServiceMenu({ environmentId }: { environmentId: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button />}>
        <Plus /> Créer un service
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {CHOICES.map(({ type, label, icon: Icon }) => (
          <DropdownMenuItem key={type} onClick={() => createService({ type, environmentId })}>
            <Icon /> {label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
