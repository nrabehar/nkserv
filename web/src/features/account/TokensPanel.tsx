import { KeySquare, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import type { ApiToken } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { Form, SubmitButton } from '@/components/common/Form'
import { Panel } from '@/components/common/Panel'
import { byText, ListView } from '@/components/common/ListView'
import { PickInput } from '@/components/common/PickInput'
import { SecretValue } from '@/components/common/SecretValue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { runAction } from '@/lib/feedback'
import { formatDate } from '@/lib/format'

const SCOPES = [
  { value: 'read', label: 'Lecture' },
  { value: 'write', label: 'Lecture et écriture' },
]

const NAMES = ['deploiement', 'integration-continue', 'scripts'].map((value) => ({ value, label: value }))
const DURATIONS = [7, 30, 90, 365].map((days) => ({ value: String(days), label: `${days} jours` }))

export function TokensPanel() {
  const { data: tokens, reload } = useResource<ApiToken[]>('/tokens')
  const [created, setCreated] = useState('')
  const revoke = async (token: ApiToken) => {
    const accepted = await confirm({
      title: `Révoquer ${token.name} ?`,
      description: 'Les scripts qui utilisent ce jeton ne pourront plus se connecter.',
      actionLabel: 'Révoquer',
      destructive: true,
    })
    if (accepted && (await runAction(() => api.delete(`/tokens/${token.id}`), 'Jeton révoqué'))) await reload()
  }
  return (
    <Panel title="Jetons d'API" description="Pour vos scripts et votre intégration continue.">
      <div className="grid gap-4">
        {created && (
          <Alert>
            <AlertTitle>Copiez ce jeton maintenant</AlertTitle>
            <AlertDescription>
              Il ne sera plus affiché.
              <SecretValue value={created} label="Nouveau jeton" />
            </AlertDescription>
          </Alert>
        )}
        <ListView
          compact
          items={tokens ?? []}
          itemKey={(token) => token.id}
          search={(token) => token.name}
          empty={{ icon: KeySquare, title: 'Aucun jeton' }}
          filters={[{ label: 'Droits', options: SCOPES, match: (token, value) => token.scope === value }]}
          sorts={[
            { label: 'Par nom', compare: byText((token) => token.name) },
            { label: 'Expire bientôt', compare: byText((token) => token.expiresAt) },
          ]}
        >
          {(shown) => (
            <ul className="divide-y">
              {shown.map((token) => (
                <li key={token.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
                  <span className="font-medium">{token.name}</span>
                  <span className="text-muted-foreground text-xs">
                    {SCOPES.find((scope) => scope.value === token.scope)?.label}
                  </span>
                  <span className="text-muted-foreground ml-auto text-xs">Expire le {formatDate(token.expiresAt)}</span>
                  <Button variant="ghost" size="icon-sm" aria-label={`Révoquer ${token.name}`} onClick={() => revoke(token)}>
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </ListView>
        <Form
          resetOnSuccess
          className="border-t pt-4"
          onSubmit={async (values) => {
            const { token } = await api.post<{ token: string }>('/tokens', { ...values, days: Number(values.days) })
            setCreated(token)
            await reload()
          }}
        >
          <PickInput label="Nom" name="name" options={NAMES} custom={{ placeholder: 'Nom du jeton' }} />
          <PickInput label="Droits" name="scope" options={SCOPES} />
          <PickInput label="Durée de validité" name="days" options={DURATIONS} defaultValue="90" />
          <SubmitButton className="justify-self-end">Créer un jeton</SubmitButton>
        </Form>
      </div>
    </Panel>
  )
}
