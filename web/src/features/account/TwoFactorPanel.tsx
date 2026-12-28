import { useState } from 'react'
import { api } from '@/api/client'
import { Form, SubmitButton, TextInput } from '@/components/common/Form'
import { Panel } from '@/components/common/Panel'
import { SecretValue } from '@/components/common/SecretValue'
import { Button } from '@/components/ui/button'
import { notify, runAction } from '@/lib/feedback'

export function TwoFactorPanel({ enabled, onChange }: { enabled: boolean; onChange: () => void }) {
  const [secret, setSecret] = useState('')
  const configure = () => runAction(async () => setSecret((await api.post<{ secret: string }>('/account/totp')).secret))
  const send = (path: string, success: string) => async (values: Record<string, string>) => {
    await api.post(path, values)
    setSecret('')
    notify(success)
    onChange()
  }
  return (
    <Panel title="Double authentification" description="Un code à 6 chiffres en plus du mot de passe.">
      {enabled ? (
        <Form resetOnSuccess onSubmit={send('/account/totp/disable', 'Double authentification désactivée')}>
          <p className="text-sm font-medium">Elle est activée.</p>
          <TextInput label="Mot de passe" name="password" type="password" autoComplete="current-password" required />
          <SubmitButton variant="outline" className="justify-self-end">
            Désactiver
          </SubmitButton>
        </Form>
      ) : secret ? (
        <Form onSubmit={send('/account/totp/enable', 'Double authentification activée')}>
          <p className="text-sm">Saisissez cette clé dans votre application d'authentification, puis le code qu'elle affiche.</p>
          <SecretValue value={secret} label="Clé d'authentification" />
          <TextInput label="Code à 6 chiffres" name="code" inputMode="numeric" autoComplete="one-time-code" required />
          <SubmitButton className="justify-self-end">Activer</SubmitButton>
        </Form>
      ) : (
        <Button onClick={configure}>Configurer</Button>
      )}
    </Panel>
  )
}
