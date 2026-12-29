import { useState } from 'react'
import { api } from '@/api/client'
import { Form, SubmitButton, TextInput } from '@/components/common/Form'
import { Card, CardContent } from '@/components/ui/card'
import { navigate } from '@/hooks/useRoute'
import { notify } from '@/lib/feedback'
import { AuthLayout } from './AuthLayout.tsx'

export function ResetPasswordPage({ token, onDone }: { token: string; onDone: () => void }) {
  const [visible, setVisible] = useState(false)
  return (
    <AuthLayout title="Choisir un mot de passe" description="Les autres sessions et les jetons de ce compte seront fermés.">
      <Card>
        <CardContent>
          <Form
            onSubmit={async (values) => {
              await api.post('/auth/reset', { token, password: values.password })
              notify('Mot de passe enregistré. Vous pouvez vous connecter.')
              navigate()
              onDone()
            }}
          >
            <TextInput
              label="Nouveau mot de passe"
              name="password"
              type={visible ? 'text' : 'password'}
              autoComplete="new-password"
              minLength={12}
              hint="12 caractères au moins. Votre gestionnaire de mots de passe peut en proposer un."
              required
              autoFocus
            />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={visible} onChange={(event) => setVisible(event.target.checked)} />
              Afficher le mot de passe
            </label>
            <SubmitButton size="lg">Enregistrer</SubmitButton>
          </Form>
        </CardContent>
      </Card>
    </AuthLayout>
  )
}
