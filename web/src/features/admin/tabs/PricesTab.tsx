import { api } from '@/api/client'
import type { Price } from '@/api/types'
import { Form, SubmitButton, TextInput } from '@/components/common/Form'
import { Panel } from '@/components/common/Panel'
import { notify } from '@/lib/feedback'
import { METRIC_LABELS, METRIC_UNITS } from '@/lib/labels'

export function PricesTab({ prices, reload }: { prices: Price[]; reload: () => Promise<void> }) {
  return (
    <Panel title="Prix" description="Un nouveau prix vaut pour l'usage à venir. L'usage déjà enregistré ne change pas.">
      <div className="divide-y">
        {prices.map(({ metric, unitPrice }) => (
          <Form
            key={metric}
            className="py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,20rem)_auto] sm:items-end sm:justify-start"
            onSubmit={async ({ value }) => {
              await api.post('/admin/prices', { metric, unitPrice: Number(value) })
              notify('Prix enregistré')
              await reload()
            }}
          >
            <TextInput
              label={METRIC_LABELS[metric]}
              name="value"
              type="number"
              step="any"
              min="0"
              defaultValue={unitPrice}
              suffix="$"
              hint={`Par ${METRIC_UNITS[metric]}`}
              required
            />
            <SubmitButton variant="outline" className="sm:mb-6">
              Changer
            </SubmitButton>
          </Form>
        ))}
      </div>
    </Panel>
  )
}
