import { api } from '@/api/client'
import type { Plan } from '@/api/types'
import { Form, SelectInput, SubmitButton, TextInput } from '@/components/common/Form'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { notify } from '@/lib/feedback'

type Props = { open: boolean; onOpenChange: (open: boolean) => void; plans: Plan[]; reload: () => Promise<void> }

export function NewUserDialog({ open, onOpenChange, plans, reload }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nouvel utilisateur</DialogTitle>
          <DialogDescription>Transmettez-lui le mot de passe provisoire par un canal sûr.</DialogDescription>
        </DialogHeader>
        <Form
          onSubmit={async (values) => {
            await api.post('/admin/users', values)
            await reload()
            notify('Utilisateur créé')
            onOpenChange(false)
          }}
        >
          <TextInput label="Adresse e-mail" name="email" type="email" required />
          <TextInput
            label="Mot de passe provisoire"
            name="password"
            minLength={12}
            autoComplete="off"
            hint="12 caractères au moins."
            required
          />
          <SelectInput label="Offre" name="planId" options={plans.map((plan) => ({ value: plan.id, label: plan.name }))} />
          <SubmitButton className="justify-self-end">Créer</SubmitButton>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
