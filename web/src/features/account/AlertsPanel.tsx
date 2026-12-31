import { api } from '@/api/client'
import { Form, SubmitButton, SwitchInput, TextInput } from '@/components/common/Form'
import { Panel } from '@/components/common/Panel'
import { PasteButton } from '@/components/common/PasteButton'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { notify, runAction } from '@/lib/feedback'
import { useState } from 'react'

type Alerts = { emailAvailable: boolean; email: boolean; webhookHost: string | null }

export function AlertsPanel() {
  const { data, reload } = useResource<Alerts>('/alerts')
  const [webhook, setWebhook] = useState('')
  if (!data) return null
  const save = (body: object, done: string) =>
    runAction(async () => {
      await api.put('/alerts', body)
      notify(done)
      await reload()
    })
  const test = () =>
    runAction(async () => {
      await api.post('/alerts/test', {})
      notify('Message d’essai envoyé')
    })
  const active = data.email || !!data.webhookHost
  return (
    <Panel
      title="Alertes"
      description="Déploiements, pannes, quota et abonnement."
      action={
        active && (
          <Button variant="outline" size="sm" onClick={test}>
            Envoyer un essai
          </Button>
        )
      }
    >
      <div className="grid gap-4">
        <SwitchInput
          label="Par e-mail"
          hint={data.emailAvailable ? 'À l’adresse de votre compte.' : 'L’administrateur n’a pas configuré l’envoi d’e-mails.'}
          checked={data.email}
          disabled={!data.emailAvailable}
          onCheckedChange={(email) => void save({ email }, 'Alertes enregistrées')}
        />
        <Form
          onSubmit={async () => {
            await save({ webhook }, 'Webhook enregistré')
            setWebhook('')
          }}
        >
          <TextInput
            label="Webhook"
            hint="Slack, Discord, Teams, Google Chat, Mattermost ou ntfy. Telegram : https://api.telegram.org/bot<jeton>/sendMessage?chat_id=<numéro>"
            name="webhook"
            type="url"
            required
            value={webhook}
            onChange={(event) => setWebhook(event.target.value)}
            placeholder={data.webhookHost ? `Enregistré sur ${data.webhookHost}` : 'https://…'}
          />
          <div className="flex flex-wrap justify-end gap-2">
            <PasteButton onPaste={setWebhook} />
            {data.webhookHost && (
              <Button type="button" variant="ghost" onClick={() => void save({ webhook: '' }, 'Webhook retiré')}>
                Retirer
              </Button>
            )}
            <SubmitButton>Enregistrer</SubmitButton>
          </div>
        </Form>
      </div>
    </Panel>
  )
}
