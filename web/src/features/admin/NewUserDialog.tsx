import { useState } from 'react'
import { api } from '@/api/client'
import type { Plan } from '@/api/types'
import { Form, SubmitButton, TextInput } from '@/components/common/Form'
import { PickInput } from '@/components/common/PickInput'
import { SecretValue } from '@/components/common/SecretValue'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { notify } from '@/lib/feedback'

type Props = { open: boolean; onOpenChange: (open: boolean) => void; plans: Plan[]; reload: () => Promise<void> }

export function NewUserDialog({ open, onOpenChange, ...props }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nouvel utilisateur</DialogTitle>
          <DialogDescription>La personne choisit son mot de passe avec un lien valable 3 jours.</DialogDescription>
        </DialogHeader>
        <NewUserForm {...props} />
      </DialogContent>
    </Dialog>
  )
}

/** Monté à chaque ouverture : le lien de la fois précédente ne reste pas affiché. */
function NewUserForm({ plans, reload }: Pick<Props, 'plans' | 'reload'>) {
  const [invitation, setInvitation] = useState<{ link: string; sent: boolean }>()
  if (invitation)
    return (
      <div className="grid min-w-0 gap-3">
        <p className="text-sm">
          {invitation.sent
            ? 'L’invitation est partie par e-mail. Vous pouvez aussi copier le lien.'
            : 'Copiez ce lien et transmettez-le par un canal sûr.'}
        </p>
        <SecretValue value={invitation.link} label="Lien d’invitation" />
      </div>
    )
  return (
    <Form
      onSubmit={async (values) => {
        const created = await api.post<{ link: string; sent: boolean }>('/admin/users', values)
        await reload()
        notify('Utilisateur créé')
        setInvitation(created)
      }}
    >
      <TextInput label="Adresse e-mail" name="email" type="email" required autoFocus />
      <PickInput label="Offre" name="planId" options={plans.map((plan) => ({ value: plan.id, label: plan.name }))} />
      <SubmitButton className="justify-self-end">Inviter</SubmitButton>
    </Form>
  )
}
