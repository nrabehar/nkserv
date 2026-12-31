import { FolderPlus } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import { Form, SLUG, SubmitButton } from '@/components/common/Form'
import { PickInput } from '@/components/common/PickInput'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { navigate } from '@/hooks/useRoute'
import { uniqueName } from '@/lib/suggest'

const IDEAS = ['site', 'boutique', 'api', 'outils', 'essais']

type Props = { taken: string[]; onCreated: () => Promise<void> }

export function NewProjectDialog({ taken, onCreated }: Props) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const show = (next: boolean) => {
    if (next) setName(uniqueName('projet', taken))
    setOpen(next)
  }
  return (
    <Dialog open={open} onOpenChange={show}>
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
            const { id } = await api.post<{ id: string }>('/projects', values)
            await onCreated()
            setOpen(false)
            navigate('projet', id)
          }}
        >
          <PickInput
            label="Nom"
            name="name"
            value={name}
            onValueChange={setName}
            options={IDEAS.filter((idea) => !taken.includes(idea)).map((idea) => ({ value: idea, label: idea }))}
            custom={SLUG}
            hint="Minuscules, chiffres et tirets."
          />
          <SubmitButton>Créer le projet</SubmitButton>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
