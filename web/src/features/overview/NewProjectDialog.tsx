import { FolderPlus } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import { Form, SlugInput, SubmitButton } from '@/components/common/Form'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { notify } from '@/lib/feedback'

export function NewProjectDialog({ onCreated }: { onCreated: () => Promise<void> }) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" />}>
        <FolderPlus /> Nouveau projet
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nouveau projet</DialogTitle>
          <DialogDescription>Les services d'un même projet se joignent entre eux par leur nom.</DialogDescription>
        </DialogHeader>
        <Form
          onSubmit={async (values) => {
            await api.post('/projects', values)
            await onCreated()
            setOpen(false)
            notify('Projet créé')
          }}
        >
          <SlugInput autoFocus />
          <SubmitButton>Créer le projet</SubmitButton>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
