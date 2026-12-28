import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import type { ApiToken } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { Form, SelectInput, SubmitButton, TextInput } from '@/components/common/Form'
import { Panel } from '@/components/common/Panel'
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
        <ul className="divide-y">
          {tokens?.map((token) => (
            <li key={token.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm first:pt-0">
              <span className="font-medium">{token.name}</span>
              <span className="text-muted-foreground text-xs">{SCOPES.find((scope) => scope.value === token.scope)?.label}</span>
              <span className="text-muted-foreground ml-auto text-xs">Expire le {formatDate(token.expiresAt)}</span>
              <Button variant="ghost" size="icon-sm" aria-label={`Révoquer ${token.name}`} onClick={() => revoke(token)}>
                <Trash2 />
              </Button>
            </li>
          ))}
          {tokens?.length === 0 && <li className="text-muted-foreground text-sm">Aucun jeton.</li>}
        </ul>
        <Form
          resetOnSuccess
          className="border-t pt-4 sm:grid-cols-[minmax(0,1fr)_14rem_8rem_auto] sm:items-end"
          onSubmit={async (values) => {
            const { token } = await api.post<{ token: string }>('/tokens', { ...values, days: Number(values.days) })
            setCreated(token)
            await reload()
          }}
        >
          <TextInput label="Nom" name="name" required />
          <SelectInput label="Droits" name="scope" options={SCOPES} />
          <TextInput label="Durée" name="days" type="number" min="1" max="365" defaultValue="90" suffix="jours" />
          <SubmitButton className="h-9">Créer un jeton</SubmitButton>
        </Form>
      </div>
    </Panel>
  )
}
