import { type ComponentProps, type ReactNode, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { BarePanel } from './Panel.tsx'

type Props = Pick<ComponentProps<typeof Button>, 'variant' | 'size' | 'aria-label'> & {
  label: ReactNode
  title: string
  wide?: boolean
  /** Une fonction reçoit de quoi fermer la fenêtre après un envoi réussi. */
  children: ReactNode | ((close: () => void) => ReactNode)
}

/** Ce qu'on ne fait pas à chaque visite : un bouton, et le formulaire dans sa fenêtre. */
export function DialogButton({ label, title, children, wide, variant = 'outline', size = 'sm', ...props }: Props) {
  const [open, setOpen] = useState(false)
  return (
    // Une confirmation ouverte par-dessus ne doit pas refermer la fenêtre.
    <Dialog open={open} onOpenChange={setOpen} disablePointerDismissal>
      <DialogTrigger render={<Button type="button" variant={variant} size={size} {...props} />}>{label}</DialogTrigger>
      <DialogContent className={`max-h-[88dvh] overflow-y-auto ${wide ? 'sm:max-w-5xl' : 'sm:max-w-xl'}`}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <BarePanel value={true}>{typeof children === 'function' ? children(() => setOpen(false)) : children}</BarePanel>
      </DialogContent>
    </Dialog>
  )
}
