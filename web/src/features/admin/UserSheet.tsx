import { RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import type { AdminUser, Me, Plan } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { Form, SelectInput, SubmitButton } from '@/components/common/Form'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useResource } from '@/hooks/useResource'
import { notify, runAction } from '@/lib/feedback'
import { formatDay, formatMb, formatNumber } from '@/lib/format'
import { AccessSection } from './AccessSection.tsx'
import { SubscriptionEnd } from './SubscriptionEnd.tsx'
import { LimitFields, readLimits } from './LimitFields.tsx'
import { resetLimits } from './resetLimits.ts'
import { UserServices } from './UserServices.tsx'

type Props = { user?: AdminUser; plans: Plan[]; reload: () => Promise<void>; onClose: () => void }

/** La gestion d'un compte s'ouvre à côté de la liste, qui reste visible. */
export function UserSheet({ user, plans, reload, onClose }: Props) {
  return (
    <Sheet open={!!user} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
        {user && <UserForms key={user.id} user={user} plans={plans} reload={reload} onClose={onClose} />}
      </SheetContent>
    </Sheet>
  )
}

function UserForms({ user, plans, reload, onClose }: Props & { user: AdminUser }) {
  const path = `/admin/users/${user.id}`
  // Son propre accès se change depuis la page Compte.
  const { data: me } = useResource<Me>('/me')
  const self = me?.id === user.id
  const [planId, setPlanId] = useState(user.planId)
  const plan = plans.find((entry) => entry.id === planId)
  // Une autre offre apporte ses propres limites.
  const overrides = planId === user.planId ? user.overrides : {}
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
  const remove = async () => {
    const accepted = await confirm({
      title: 'Supprimer ce compte ?',
      description: `Les projets, services, données et sauvegardes de ${user.email} seront effacés. Cette action est définitive.`,
      actionLabel: 'Supprimer définitivement',
      destructive: true,
      acknowledge: 'Je comprends que les données seront effacées.',
    })
    if (!accepted || !(await runAction(() => api.delete(path), 'Compte supprimé'))) return
    onClose()
    await reload()
  }
  return (
    <>
      <SheetHeader>
        <SheetTitle className="break-all">{user.email}</SheetTitle>
        <SheetDescription>
          {user.paidUntil ? `Abonnement jusqu’au ${formatDay(user.paidUntil)}` : 'Offre sans date de fin'}. Ce mois-ci,{' '}
          {formatNumber(user.usage.egress_gb, 2)} Go de trafic et {formatNumber(user.usage.build_minutes, 0)} min de build,{' '}
          {formatMb(user.usage.disk_mb)} de disque.
        </SheetDescription>
      </SheetHeader>
      <div className="grid gap-6 px-4 pb-6">
        {me && !self && (
          <>
            <UserServices user={user} />
            <Separator />
          </>
        )}
        <SubscriptionEnd key={user.paidUntil} user={user} reload={reload} />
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
            options={plans.map(({ id, name }) => ({ value: id, label: name }))}
            value={planId}
            onValueChange={setPlanId}
          />
          <p className="text-muted-foreground text-xs">Chaque limite suit l'offre tant que vous ne la changez pas.</p>
          <LimitFields key={planId + JSON.stringify(overrides)} values={overrides} inherited={plan?.limits} />
          <div className="flex flex-wrap justify-end gap-2">
            {Object.keys(user.overrides).length > 0 && (
              <Button type="button" variant="outline" onClick={() => void resetLimits([user], reload)}>
                <RotateCcw /> Remettre les limites de l'offre
              </Button>
            )}
            <SubmitButton>Enregistrer les limites</SubmitButton>
          </div>
        </Form>
        {me && !self && (
          <>
            <Separator />
            <AccessSection user={user} reload={reload} />
          </>
        )}
        <Separator />
        <Button variant={active ? 'destructive' : 'default'} onClick={toggleStatus}>
          {active ? 'Suspendre le compte' : 'Réactiver le compte'}
        </Button>
        {me && !self && (
          <Button variant="ghost" className="text-destructive" onClick={remove}>
            Supprimer le compte
          </Button>
        )}
      </div>
    </>
  )
}
