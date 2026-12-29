import { TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import type { Me, Project } from '@/api/types'
import { DialogButton } from '@/components/common/DialogButton'
import { Loading } from '@/components/common/Loading'
import { PageHeader } from '@/components/common/PageHeader'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { useResource } from '@/hooks/useResource'
import { CurrentPlan } from './CurrentPlan.tsx'
import { History } from './History.tsx'
import { PaymentForm } from './PaymentForm.tsx'
import { PlanCards } from './PlanCards.tsx'
import { ResourceSummary } from './ResourceSummary.tsx'
import type { Subscription } from './types.ts'

export function SubscriptionPage({ me }: { me: Me }) {
  const { data, error, reload } = useResource<Subscription>('/subscription', 15_000)
  const { data: projects } = useResource<Project[]>('/projects')
  const [chosen, setChosen] = useState<string>()
  if (!data || !projects) return <Loading error={error} onRetry={reload} />
  // Proposé d'avance : l'offre payante en cours, sinon la première qui convient.
  const payable = data.plans.filter((plan) => plan.price > 0 && !plan.tooSmall.length)
  const selected = payable.find((plan) => plan.id === (chosen ?? data.planId)) ?? payable[0]
  // Suspendu pour une autre raison que l'échéance : payer ne rouvrira pas le compte.
  const blocked = me.status === 'suspended' && me.suspendReason !== 'Abonnement expiré'
  return (
    <>
      <PageHeader title="Abonnement" />
      <CurrentPlan subscription={data} />
      {blocked && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>Un paiement ne rouvrira pas ce compte</AlertTitle>
          <AlertDescription>
            Suspension : {me.suspendReason}. Contactez l’administrateur avant d’envoyer de l’argent.
          </AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap gap-2">
        <DialogButton variant="default" size="default" label="Payer ou changer d'offre" title="Offres" wide>
          <PlanCards subscription={data} selected={selected?.id} onSelect={setChosen} />
          {selected && <PaymentForm subscription={data} plan={selected} reload={reload} />}
        </DialogButton>
        {!!data.requests.length && (
          <DialogButton size="default" label="Mes paiements" title="Vos paiements" wide>
            <History requests={data.requests} />
          </DialogButton>
        )}
      </div>
      <ResourceSummary me={me} projects={projects} />
    </>
  )
}
