import { Plus } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import type { Plan } from '@/api/types'
import { Form, type FormValues, SubmitButton, SwitchInput, TextInput } from '@/components/common/Form'
import { Panel } from '@/components/common/Panel'
import { Button } from '@/components/ui/button'
import { notify } from '@/lib/feedback'
import { LimitFields, readLimits } from '../LimitFields.tsx'

const NEW = 'new'
const toPlan = (values: FormValues) => ({ limits: readLimits(values), billed: values.billed === 'on' })

export function PlansTab({ plans, reload }: { plans: Plan[]; reload: () => Promise<void> }) {
  const [selectedId, setSelectedId] = useState(plans[0]?.id ?? NEW)
  const plan = plans.find((entry) => entry.id === selectedId)
  const submit = async (values: FormValues) => {
    if (plan) await api.put(`/admin/plans/${plan.id}`, toPlan(values))
    else await api.post('/admin/plans', { name: values.name, ...toPlan(values) })
    notify(plan ? 'Offre enregistrée' : 'Offre créée')
    await reload()
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Offres">
        {plans.map((entry) => (
          <Button
            key={entry.id}
            variant={entry.id === selectedId ? 'default' : 'outline'}
            aria-pressed={entry.id === selectedId}
            onClick={() => setSelectedId(entry.id)}
          >
            {entry.name}
          </Button>
        ))}
        <Button variant={plan ? 'ghost' : 'default'} onClick={() => setSelectedId(NEW)}>
          <Plus /> Nouvelle offre
        </Button>
      </div>
      <Panel
        title={plan ? `Offre ${plan.name}` : 'Nouvelle offre'}
        description="Les limites s'appliquent à tous les comptes de l'offre."
      >
        <Form key={selectedId} onSubmit={submit} className="gap-6">
          {!plan && <TextInput className="max-w-sm" label="Nom" name="name" required />}
          <LimitFields values={(plan ?? plans[0])?.limits} required />
          <SwitchInput className="max-w-sm" label="Usage facturé" name="billed" defaultChecked={plan?.billed ?? true} />
          <SubmitButton className="justify-self-end">{plan ? "Enregistrer l'offre" : "Créer l'offre"}</SubmitButton>
        </Form>
      </Panel>
    </div>
  )
}
