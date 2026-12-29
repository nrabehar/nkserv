import { KeyRound } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import { Form, SubmitButton, TextInput } from '@/components/common/Form'
import { Panel } from '@/components/common/Panel'
import { SecretValue } from '@/components/common/SecretValue'
import { Button } from '@/components/ui/button'
import { notify } from '@/lib/feedback'
import { randomSecret } from '@/lib/suggest'

export function PasswordPanel() {
  const [next, setNext] = useState('')
  const [generated, setGenerated] = useState('')
  const generate = () => {
    const password = randomSecret(20)
    setNext(password)
    setGenerated(password)
  }
  return (
    <Panel title="Mot de passe" description="Le changer ferme vos autres sessions.">
      <Form
        onSubmit={async (values) => {
          await api.post('/account/password', values)
          notify('Mot de passe changé')
          setNext('')
          setGenerated('')
        }}
      >
        <TextInput label="Mot de passe actuel" name="password" type="password" autoComplete="current-password" required />
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
          <TextInput
            label="Nouveau mot de passe"
            name="next"
            type="password"
            autoComplete="new-password"
            minLength={12}
            value={next}
            onChange={(event) => setNext(event.target.value)}
            required
          />
          <Button type="button" variant="outline" className="h-9" onClick={generate}>
            <KeyRound /> Générer
          </Button>
        </div>
        {generated && generated === next && (
          <div className="grid gap-2">
            <p className="text-muted-foreground text-xs">Gardez-le dans votre gestionnaire de mots de passe avant de valider.</p>
            <SecretValue value={generated} label="Mot de passe généré" secret />
          </div>
        )}
        <SubmitButton className="justify-self-end">Changer le mot de passe</SubmitButton>
      </Form>
    </Panel>
  )
}
