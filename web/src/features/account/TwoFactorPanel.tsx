import QRCode from 'qrcode'
import { useState } from 'react'
import { api } from '@/api/client'
import { Form, SubmitButton, TextInput } from '@/components/common/Form'
import { Panel } from '@/components/common/Panel'
import { SecretValue } from '@/components/common/SecretValue'
import { Button } from '@/components/ui/button'
import { notify, runAction } from '@/lib/feedback'

type Setup = { secret: string; qr: string }

export function TwoFactorPanel({ enabled, onChange }: { enabled: boolean; onChange: () => void }) {
  const [setup, setSetup] = useState<Setup>()
  const configure = () =>
    runAction(async () => {
      const { secret, uri } = await api.post<{ secret: string; uri: string }>('/account/totp')
      setSetup({ secret, qr: await QRCode.toDataURL(uri, { margin: 1, width: 192 }) })
    })
  const send = (path: string, success: string) => async (values: Record<string, string>) => {
    await api.post(path, values)
    setSetup(undefined)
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
      ) : setup ? (
        <Form onSubmit={send('/account/totp/enable', 'Double authentification activée')}>
          <p className="text-sm">
            Scannez ce code avec votre application d'authentification, puis indiquez le code qu'elle affiche.
          </p>
          <img
            src={setup.qr}
            alt="Code QR de configuration"
            width={192}
            height={192}
            className="mx-auto rounded-lg border bg-white p-2"
          />
          <details className="text-sm">
            <summary className="text-muted-foreground cursor-pointer">Impossible de scanner</summary>
            <div className="pt-2">
              <SecretValue value={setup.secret} label="Clé d'authentification" />
            </div>
          </details>
          <TextInput
            label="Code à 6 chiffres"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            onChange={(event) => event.target.value.length === 6 && event.target.form?.requestSubmit()}
            required
            autoFocus
          />
          <SubmitButton className="justify-self-end">Activer</SubmitButton>
        </Form>
      ) : (
        <Button onClick={configure}>Configurer</Button>
      )}
    </Panel>
  )
}
