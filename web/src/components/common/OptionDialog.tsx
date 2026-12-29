import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'

type Props = { label: string; summary?: string; icon?: LucideIcon; title?: string; wide?: boolean; children: ReactNode }

/**
 * Un réglage facultatif : un bouton qui montre la valeur en cours, et une fenêtre pour la changer.
 * La fenêtre sort du formulaire : la valeur doit vivre dans l'état du parent.
 */
export function OptionDialog({ label, summary, icon: Icon, title = label, wide, children }: Props) {
  return (
    <Dialog>
      <DialogTrigger render={<Button type="button" variant="outline" size="sm" />}>
        {Icon && <Icon />}
        {label}
        {summary && <span className="text-muted-foreground font-normal">{summary}</span>}
      </DialogTrigger>
      <DialogContent className={`max-h-[85dvh] overflow-y-auto ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {children}
        <DialogFooter>
          <DialogClose render={<Button type="button" />}>Terminé</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
