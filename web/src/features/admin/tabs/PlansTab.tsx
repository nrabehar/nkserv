import { Plus, Tags } from 'lucide-react'
import { api } from '@/api/client'
import type { Plan } from '@/api/types'
import { Form, type FormValues, SubmitButton, SwitchInput } from '@/components/common/Form'
import { DialogButton } from '@/components/common/DialogButton'
import { byNumber, byText, ListView } from '@/components/common/ListView'
import { PickInput } from '@/components/common/PickInput'
import { notify } from '@/lib/feedback'
import { CURRENCY, formatMb, formatMoney, formatNumber } from '@/lib/format'
import { LimitFields, readLimits } from '../LimitFields.tsx'

const toPlan = (values: FormValues) => ({
  limits: readLimits(values),
  price: Number(values.price),
  offered: values.offered === 'on',
})

const PRICES = [0, 20_000, 40_000, 60_000, 100_000, 200_000].map((value) => ({
  value: String(value),
  label: value ? formatMoney(value) : 'Gratuit',
}))

const PLAN_NAMES = ['Essai', 'Solo', 'Pro', 'Équipe', 'Entreprise']
const freeNames = (plans: Plan[]) =>
  PLAN_NAMES.filter((name) => !plans.some((plan) => plan.name === name)).map((name) => ({ value: name, label: name }))

export function PlansTab({ plans, reload }: { plans: Plan[]; reload: () => Promise<void> }) {
  const add = (
    <DialogButton
      variant="default"
      size="default"
      title="Nouvelle offre"
      wide
      label={
        <>
          <Plus /> Nouvelle offre
        </>
      }
    >
      {(close) => <PlanForm plans={plans} reload={reload} done={close} />}
    </DialogButton>
  )
  return (
    <ListView
      items={plans}
      itemKey={(plan) => plan.id}
      search={(plan) => plan.name}
      actions={add}
      empty={{ icon: Tags, title: 'Aucune offre' }}
      filters={[
        {
          label: 'Proposée',
          options: [
            { value: 'oui', label: 'Proposée aux utilisateurs' },
            { value: 'non', label: 'Retirée' },
          ],
          match: (plan, value) => plan.offered === (value === 'oui'),
        },
      ]}
      columns={[
        { header: 'Offre', className: 'font-medium', sort: byText((plan) => plan.name), cell: (plan) => plan.name },
        {
          header: 'Prix par mois',
          sort: byNumber((plan) => plan.price),
          cell: (plan) => (plan.price ? formatMoney(plan.price) : 'Gratuit'),
        },
        {
          header: 'Mémoire',
          sort: byNumber((plan) => plan.limits.memoryMb),
          cell: (plan) => formatMb(plan.limits.memoryMb),
        },
        { header: 'Processeur', sort: byNumber((plan) => plan.limits.cpu), cell: (plan) => formatNumber(plan.limits.cpu, 2) },
        { header: 'Disque', sort: byNumber((plan) => plan.limits.diskMb), cell: (plan) => formatMb(plan.limits.diskMb) },
        { header: 'Proposée', cell: (plan) => (plan.offered ? 'Oui' : 'Non') },
        {
          header: 'Actions',
          className: 'text-right',
          cell: (plan) => (
            <DialogButton label="Modifier" title={`Offre ${plan.name}`} wide>
              {(close) => <PlanForm plan={plan} plans={plans} reload={reload} done={close} />}
            </DialogButton>
          ),
        },
      ]}
    />
  )
}

type PlanFormProps = { plan?: Plan; plans: Plan[]; reload: () => Promise<void>; done: () => void }

function PlanForm({ plan, plans, reload, done }: PlanFormProps) {
  const submit = async (values: FormValues) => {
    if (plan) await api.put(`/admin/plans/${plan.id}`, toPlan(values))
    else await api.post('/admin/plans', { name: values.name, ...toPlan(values) })
    notify(plan ? 'Offre enregistrée' : 'Offre créée')
    done()
    await reload()
  }
  return (
    <Form onSubmit={submit} className="gap-6">
      {!plan && (
        <PickInput
          label="Nom"
          name="name"
          options={freeNames(plans)}
          custom={{ placeholder: "Nom de l'offre", required: true }}
        />
      )}
      <PickInput
        label="Prix par mois"
        name="price"
        options={PRICES}
        defaultValue={String(plan?.price ?? 0)}
        custom={{ type: 'number', min: '0', step: '100', suffix: CURRENCY, required: true }}
      />
      <LimitFields values={(plan ?? plans[0])?.limits} />
      <SwitchInput className="max-w-sm" label="Proposée aux utilisateurs" name="offered" defaultChecked={plan?.offered ?? true} />
      <SubmitButton className="justify-self-end">{plan ? "Enregistrer l'offre" : "Créer l'offre"}</SubmitButton>
    </Form>
  )
}
