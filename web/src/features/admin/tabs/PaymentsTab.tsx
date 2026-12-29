import { Banknote, Check, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import { confirm } from '@/components/common/confirm'
import { CopyButton } from '@/components/common/CopyButton'
import { Form, SubmitButton, TextInput } from '@/components/common/Form'
import { Loading } from '@/components/common/Loading'
import { DialogButton } from '@/components/common/DialogButton'
import { byNumber, byText, choicesOf, ListView } from '@/components/common/ListView'
import { PasteButton } from '@/components/common/PasteButton'
import { PickInput } from '@/components/common/PickInput'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import type { PaymentMethod } from '@/features/subscription/types'
import { notify, runAction } from '@/lib/feedback'
import { formatDate, formatMoney } from '@/lib/format'
import { type AdminPayments, PAYMENTS_PATH, useAdminPayments } from '../useAdminPayments.ts'

type Request = AdminPayments['requests'][number]

const REASONS = ['Référence introuvable', 'Montant différent', 'Argent non reçu'].map((value) => ({ value, label: value }))
const NAMES = ['MVola', 'Orange Money', 'Airtel Money', 'Virement bancaire']

export function PaymentsTab() {
  const { data, error, refetch } = useAdminPayments(true)
  if (!data) return <Loading error={error?.message} onRetry={refetch} />
  // Ceux qui attendent passent devant, puis les plus récents.
  const requests = [...data.requests].sort(
    (a, b) => Number(b.status === 'pending') - Number(a.status === 'pending') || b.createdAt.localeCompare(a.createdAt),
  )
  return (
    <ListView
      items={requests}
      itemKey={(request) => request.id}
      search={(request) => `${request.email} ${request.reference} ${request.plan ?? ''}`}
      empty={{ icon: Banknote, title: 'Aucun paiement' }}
      actions={
        <DialogButton label="Moyens de paiement" title="Comment les clients paient" size="default" wide>
          <Methods methods={data.methods} reload={refetch} />
        </DialogButton>
      }
      filters={[
        {
          label: 'État',
          options: [
            { value: 'pending', label: 'À vérifier' },
            { value: 'approved', label: 'Validés' },
            { value: 'rejected', label: 'Refusés' },
          ],
          match: (request, value) => request.status === value,
        },
        {
          label: 'Moyen',
          options: choicesOf(requests, (request) => request.method),
          match: (request, value) => request.method === value,
        },
      ]}
      columns={[
        {
          header: 'Client',
          sort: byText((request) => request.email),
          cell: (request) => (
            <>
              <span className="font-medium">{request.email}</span>
              {request.plan && (
                <span className="text-muted-foreground block text-xs">
                  {request.plan} pour {request.months} mois
                </span>
              )}
            </>
          ),
        },
        {
          header: 'Montant',
          className: 'tabular-nums font-semibold',
          sort: byNumber((request) => request.amount),
          cell: (request) => formatMoney(request.amount),
        },
        {
          header: 'Référence',
          cell: (request) => (
            <span className="flex items-center gap-1">
              <span className="font-mono text-xs">{request.reference}</span>
              <CopyButton value={request.reference} label="Copier la référence" />
              <span className="text-muted-foreground text-xs">{request.method}</span>
            </span>
          ),
        },
        {
          header: 'Déclaré le',
          className: 'text-muted-foreground text-xs',
          sort: byText((request) => request.createdAt),
          cell: (request) => formatDate(request.createdAt),
        },
        { header: 'État', cell: (request) => <StatusBadge status={request.status} /> },
        {
          header: 'Actions',
          className: 'text-right',
          cell: (request) => request.status === 'pending' && <Decision request={request} reload={refetch} />,
        },
      ]}
    />
  )
}

function Decision({ request, reload }: { request: Request; reload: () => Promise<unknown> }) {
  const decide = async (body: { approve: boolean; reason?: string }) => {
    await api.post(`${PAYMENTS_PATH}/${request.id}`, body)
    notify(body.approve ? 'Abonnement activé' : 'Paiement refusé')
    await reload()
  }
  const approve = async () => {
    const accepted = await confirm({
      title: `Activer ${request.plan}, ${request.months} mois ?`,
      description: `L’abonnement de ${request.email} est prolongé tout de suite. Vérifiez que la référence ${request.reference} figure sur votre relevé avec ${formatMoney(request.amount)}.`,
      actionLabel: 'Activer',
    })
    if (accepted) await runAction(() => decide({ approve: true }))
  }
  return (
    <span className="inline-flex gap-2">
      <DialogButton label="Refuser" title={`Refuser le paiement de ${request.email}`}>
        <Form onSubmit={({ reason }) => decide({ approve: false, reason })}>
          <PickInput label="Motif envoyé au client" name="reason" options={REASONS} custom={{ maxLength: 200, required: true }} />
          <SubmitButton variant="destructive" className="justify-self-end">
            Confirmer le refus
          </SubmitButton>
        </Form>
      </DialogButton>
      <Button size="sm" onClick={approve}>
        <Check /> Valider
      </Button>
    </span>
  )
}

function Methods({ methods, reload }: { methods: PaymentMethod[]; reload: () => Promise<unknown> }) {
  const [round, setRound] = useState(0)
  const [account, setAccount] = useState('')
  const free = NAMES.filter((name) => !methods.some((entry) => entry.name === name))
  const save = async (next: PaymentMethod[]) => {
    await api.put(PAYMENTS_PATH, { methods: next })
    await reload()
  }
  const remove = async (name: string) => {
    const accepted = await confirm({
      title: `Retirer ${name} ?`,
      description: 'Les clients ne pourront plus déclarer de paiement par ce moyen.',
      actionLabel: 'Retirer',
      destructive: true,
    })
    if (accepted) await runAction(() => save(methods.filter((entry) => entry.name !== name)))
  }
  return (
    <div className="grid gap-4">
      <p className="text-muted-foreground text-sm">Ces numéros s'affichent sur la page Abonnement des clients.</p>
      <div className="grid gap-6 lg:grid-cols-2">
        {methods.length ? (
          <ul className="divide-y text-sm">
            {methods.map((entry) => (
              <li key={entry.name} className="flex items-center gap-3 py-2 first:pt-0">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{entry.name}</p>
                  <p className="text-muted-foreground truncate text-xs">
                    <span className="font-mono">{entry.account}</span>, {entry.holder}
                  </p>
                </div>
                <Button variant="ghost" size="icon-sm" aria-label={`Retirer ${entry.name}`} onClick={() => remove(entry.name)}>
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">Aucun moyen de paiement. Les clients ne peuvent rien déclarer.</p>
        )}
        <Form
          key={round}
          onSubmit={async ({ name, holder }) => {
            await save([...methods, { name: name!, account, holder: holder! }])
            notify('Moyen de paiement ajouté')
            setAccount('')
            setRound(round + 1)
          }}
        >
          <PickInput
            label="Moyen"
            name="name"
            options={free.map((value) => ({ value, label: value }))}
            custom={{ maxLength: 40, placeholder: 'Nom du moyen' }}
          />
          <div className="flex items-end gap-2">
            <TextInput
              label="Numéro ou compte"
              className="flex-1"
              value={account}
              onChange={(event) => setAccount(event.target.value)}
              maxLength={60}
              required
            />
            <PasteButton onPaste={(text) => setAccount(text.slice(0, 60))} />
          </div>
          <TextInput label="Titulaire" name="holder" defaultValue={methods.at(-1)?.holder} maxLength={80} required />
          <SubmitButton variant="outline" className="justify-self-end">
            Ajouter
          </SubmitButton>
        </Form>
      </div>
    </div>
  )
}
