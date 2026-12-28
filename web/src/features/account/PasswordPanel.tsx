import { api } from '@/api/client'
import { Form, SubmitButton, TextInput } from '@/components/common/Form'
import { Panel } from '@/components/common/Panel'
import { notify } from '@/lib/feedback'

export function PasswordPanel() {
  return (
    <Panel title="Mot de passe" description="Le changer ferme vos autres sessions.">
      <Form
        resetOnSuccess
        onSubmit={async (values) => {
          await api.post('/account/password', values)
          notify('Mot de passe changé')
        }}
      >
        <TextInput label="Mot de passe actuel" name="password" type="password" autoComplete="current-password" required />
        <TextInput
          label="Nouveau mot de passe"
          name="next"
          type="password"
          autoComplete="new-password"
          minLength={12}
          hint="12 caractères au moins."
          required
        />
        <SubmitButton className="justify-self-end">Changer le mot de passe</SubmitButton>
      </Form>
    </Panel>
  )
}
