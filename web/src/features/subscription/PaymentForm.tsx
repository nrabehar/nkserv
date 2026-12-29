import { useState } from 'react'
import { api } from '@/api/client'
import type { Plan } from '@/api/types'
import { CopyButton } from '@/components/common/CopyButton'
import { Form, SubmitButton, TextInput } from '@/components/common/Form'
import { PasteButton } from '@/components/common/PasteButton'
import { PickInput } from '@/components/common/PickInput'
import { notify } from '@/lib/feedback'
import { formatMoney } from '@/lib/format'
import type { Subscription } from './types.ts'

const DURATIONS = [1, 3, 6, 12].map((value) => ({ value: String(value), label: `${value} mois` }))

type Props = { subscription: Subscription; plan: Plan; reload: () => Promise<void> }

/** La personne paie de son côté, puis déclare la référence. L'administrateur vérifie et active. */
export function PaymentForm({ subscription, plan, reload }: Props) {
  const { methods } = subscription
  const [name, setName] = useState(methods[0]?.name)
  const [months, setMonths] = useState('1')
  const [reference, setReference] = useState('')
  const method = methods.find((entry) => entry.name === name) ?? methods[0]
  const renewing = plan.id === subscription.planId && subscription.state !== 'free'
  const total = formatMoney(plan.price * Number(months))
  return (
    <section className="grid gap-3 border-t pt-4">
      <h3 className="font-semibold">{renewing ? `Renouveler ${plan.name}` : `Passer à ${plan.name}`}</h3>
      {!method ? (
        <p className="text-muted-foreground text-sm">L'administrateur n'a pas encore indiqué comment payer. Contactez-le.</p>
      ) : (
        <Form
          className="gap-6 lg:grid-cols-2"
          onSubmit={async () => {
            await api.post('/subscription/payments', {
              planId: plan.id,
              months: Number(months),
              method: method.name,
              reference,
            })
            notify('Paiement déclaré, en attente de vérification')
            setReference('')
            await reload()
          }}
        >
          <div className="grid content-start gap-4">
            <PickInput label="Durée" options={DURATIONS} value={months} onValueChange={setMonths} />
            <PickInput
              label="Moyen de paiement"
              value={method.name}
              options={methods.map((entry) => ({ value: entry.name, label: entry.name }))}
              onValueChange={setName}
            />
          </div>
          <div className="grid content-start gap-4">
            <div className="bg-muted/50 grid gap-1 rounded-lg border p-4">
              <p className="text-sm">
                Envoyez <span className="font-semibold tabular-nums">{total}</span> à
              </p>
              <p className="flex items-center gap-2">
                <span className="font-mono text-lg break-all">{method.account}</span>
                <CopyButton value={method.account} label="Copier le numéro" />
              </p>
              <p className="text-muted-foreground text-xs">Au nom de {method.holder}</p>
            </div>
            <div className="flex items-end gap-2">
              <TextInput
                label="Référence reçue après l'envoi"
                className="flex-1"
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                maxLength={60}
                autoComplete="off"
                required
              />
              <PasteButton onPaste={(text) => setReference(text.slice(0, 60))} />
            </div>
            <SubmitButton className="justify-self-end">Déclarer le paiement de {total}</SubmitButton>
          </div>
        </Form>
      )}
    </section>
  )
}
