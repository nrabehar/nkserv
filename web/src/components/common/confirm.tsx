import { useState, useSyncExternalStore } from 'react'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'

type Request = {
  title: string
  description: string
  actionLabel: string
  destructive?: boolean
  /** Phrase à cocher avant une action irréversible. */
  acknowledge?: string
}
type Pending = Request & { resolve: (accepted: boolean) => void }

let pending: Pending | undefined
const listeners = new Set<() => void>()
const publish = (next: Pending | undefined) => {
  pending = next
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const confirm = (request: Request) => new Promise<boolean>((resolve) => publish({ ...request, resolve }))

/** À monter une fois, à la racine. */
export function ConfirmDialog() {
  const request = useSyncExternalStore(subscribe, () => pending)
  const close = (accepted: boolean) => {
    request?.resolve(accepted)
    publish(undefined)
  }
  return (
    <AlertDialog open={!!request} onOpenChange={(open) => !open && close(false)}>
      <AlertDialogContent>{request && <ConfirmBody key={request.title} request={request} onClose={close} />}</AlertDialogContent>
    </AlertDialog>
  )
}

function ConfirmBody({ request, onClose }: { request: Request; onClose: (accepted: boolean) => void }) {
  const [checked, setChecked] = useState(false)
  const locked = !!request.acknowledge && !checked
  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault()
        if (!locked) onClose(true)
      }}
    >
      <AlertDialogHeader>
        <AlertDialogTitle>{request.title}</AlertDialogTitle>
        <AlertDialogDescription>{request.description}</AlertDialogDescription>
      </AlertDialogHeader>
      {request.acknowledge && (
        <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
          <Checkbox checked={checked} onCheckedChange={(value) => setChecked(value === true)} />
          {request.acknowledge}
        </label>
      )}
      <AlertDialogFooter>
        <AlertDialogCancel>Annuler</AlertDialogCancel>
        <Button type="submit" variant={request.destructive ? 'destructive' : 'default'} disabled={locked}>
          {request.actionLabel}
        </Button>
      </AlertDialogFooter>
    </form>
  )
}
