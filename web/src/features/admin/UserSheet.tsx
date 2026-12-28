import { api } from '@/api/client'
import type { AdminUser, Plan } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { Form, SelectInput, SubmitButton, TextInput } from '@/components/common/Form'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { notify, runAction } from '@/lib/feedback'
import { formatMoney } from '@/lib/format'
import { LimitFields, readLimits } from './LimitFields.tsx'

type Props = { user?: AdminUser; plans: Plan[]; reload: () => Promise<void>; onClose: () => void }

/** La gestion d'un compte s'ouvre à côté de la liste, qui reste visible. */
export function UserSheet({ user, plans, reload, onClose }: Props) {
  return (
    <Sheet open={!!user} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
        {user && <UserForms key={user.id} user={user} plans={plans} reload={reload} />}
      </SheetContent>
    </Sheet>
  )
}

function UserForms({ user, plans, reload }: { user: AdminUser; plans: Plan[]; reload: () => Promise<void> }) {
  const path = `/admin/users/${user.id}`
  const active = user.status === 'active'
  const toggleStatus = async () => {
    const accepted = await confirm({
      title: active ? 'Suspendre ce compte ?' : 'Réactiver ce compte ?',
      description: active ? `Les applications de ${user.email} seront arrêtées.` : `${user.email} pourra de nouveau déployer.`,
      actionLabel: active ? 'Suspendre' : 'Réactiver',
      destructive: active,
    })
    if (accepted && (await runAction(() => api.patch(path, { status: active ? 'suspended' : 'active' })))) await reload()
  }
  return (
    <>
      <SheetHeader>
        <SheetTitle className="break-all">{user.email}</SheetTitle>
        <SheetDescription>Solde {formatMoney(user.balance)}</SheetDescription>
      </SheetHeader>
      <div className="grid gap-6 px-4 pb-6">
        <Form
          resetOnSuccess
          onSubmit={async ({ amount, ref, note }) => {
            const { applied } = await api.post<{ applied: boolean }>(`${path}/credit`, { amount: Number(amount), ref, note })
            notify(applied ? 'Solde mis à jour' : "Référence déjà utilisée, rien n'a changé")
            await reload()
          }}
        >
          <h3 className="font-semibold">Ajouter au solde</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextInput
              label="Montant"
              name="amount"
              type="number"
              step="0.01"
              suffix="$"
              hint="Négatif pour corriger."
              required
            />
            <TextInput label="Référence unique" name="ref" hint="Évite de créditer deux fois." required />
            <TextInput className="sm:col-span-2" label="Note" name="note" defaultValue="Crédit manuel" required />
          </div>
          <SubmitButton className="justify-self-end">Ajouter au solde</SubmitButton>
        </Form>
        <Separator />
        <Form
          onSubmit={async (values) => {
            await api.patch(path, { planId: values.planId, overrides: readLimits(values) })
            notify('Limites appliquées')
            await reload()
          }}
        >
          <SelectInput
            label="Offre"
            name="planId"
            options={plans.map((plan) => ({ value: plan.id, label: plan.name }))}
            defaultValue={user.planId}
          />
          <p className="text-muted-foreground text-xs">Un champ vide garde la valeur de l'offre, indiquée en grisé.</p>
          <LimitFields values={user.overrides} placeholders={user.limits} />
          <SubmitButton className="justify-self-end">Enregistrer les limites</SubmitButton>
        </Form>
        <Separator />
        <Button variant={active ? 'destructive' : 'default'} onClick={toggleStatus}>
          {active ? 'Suspendre le compte' : 'Réactiver le compte'}
        </Button>
      </div>
    </>
  )
}
