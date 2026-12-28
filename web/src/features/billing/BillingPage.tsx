import { api } from '@/api/client'
import type { Billing, Me } from '@/api/types'
import { Form, SubmitButton, TextInput } from '@/components/common/Form'
import { Loading } from '@/components/common/Loading'
import { PageHeader } from '@/components/common/PageHeader'
import { Panel } from '@/components/common/Panel'
import { Stat } from '@/components/common/Stat'
import { useResource } from '@/hooks/useResource'
import { notify } from '@/lib/feedback'
import { formatDate, formatMoney } from '@/lib/format'
import { MonthDetail } from './MonthDetail.tsx'
import { SpendChart } from './SpendChart.tsx'

export function BillingPage({ me }: { me: Me }) {
  const { data: billing, error, reload } = useResource<Billing>('/billing', 15_000)
  if (!billing) return <Loading error={error} onRetry={reload} />
  const spent = billing.month.reduce((total, line) => total + line.amount, 0)
  return (
    <>
      <PageHeader
        title="Facturation"
        description={
          me.billed
            ? "L'usage est déduit de votre solde."
            : "Votre offre n'est pas facturée. L'usage est mesuré à titre indicatif."
        }
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Solde" value={formatMoney(billing.balance)} />
        <Stat label="Dépensé ce mois-ci" value={formatMoney(spent, 4)} />
        <Stat label="Plafond mensuel" value={billing.spendCap === null ? 'Aucun' : formatMoney(billing.spendCap)} />
      </div>
      <SpendChart days={billing.days} />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <MonthDetail billing={billing} />
        <div className="grid gap-4">
          <Panel title="Par service" description="Ce mois-ci">
            <Lines
              lines={billing.services.map((service) => ({
                key: service.name,
                label: service.name,
                amount: formatMoney(service.amount, 4),
              }))}
              empty="Aucune dépense."
            />
          </Panel>
          <SpendCap billing={billing} reload={reload} />
        </div>
      </div>
      <Panel title="Crédits et ajustements">
        <Lines
          lines={billing.ledger.map((entry) => ({
            key: entry.id,
            label: entry.note,
            detail: formatDate(entry.at),
            amount: formatMoney(entry.amount),
          }))}
          empty="Aucun mouvement."
        />
      </Panel>
    </>
  )
}

type Line = { key: string | number; label: string; detail?: string; amount: string }

function Lines({ lines, empty }: { lines: Line[]; empty: string }) {
  if (!lines.length) return <p className="text-muted-foreground text-sm">{empty}</p>
  return (
    <ul className="max-h-80 divide-y overflow-auto text-sm">
      {lines.map((line) => (
        <li key={line.key} className="flex items-baseline gap-3 py-2 first:pt-0 last:pb-0">
          <span className="min-w-0 flex-1 truncate">{line.label}</span>
          {line.detail && <span className="text-muted-foreground text-xs">{line.detail}</span>}
          <span className="font-mono text-xs tabular-nums">{line.amount}</span>
        </li>
      ))}
    </ul>
  )
}

function SpendCap({ billing, reload }: { billing: Billing; reload: () => Promise<void> }) {
  return (
    <Panel title="Plafond mensuel" description="Une fois atteint, vos applications s'arrêtent. Les données sont conservées.">
      <Form
        onSubmit={async ({ cap }) => {
          await api.put('/billing/cap', { spendCap: cap ? Number(cap) : null })
          notify('Plafond enregistré')
          await reload()
        }}
      >
        <TextInput
          label="Montant"
          name="cap"
          type="number"
          step="0.01"
          min="0.01"
          suffix="$"
          hint="Laissez vide pour ne pas fixer de plafond."
          defaultValue={billing.spendCap ?? ''}
        />
        <SubmitButton className="justify-self-end">Enregistrer</SubmitButton>
      </Form>
    </Panel>
  )
}
