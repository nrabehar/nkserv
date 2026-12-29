import { CircleAlert } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import { Form, type FormValues, SubmitButton, TextInput } from '@/components/common/Form'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Card, CardContent } from '@/components/ui/card'
import { AuthLayout } from './AuthLayout.tsx'

/** Le code arrive dans le lien affiché par l'installation : il n'y a qu'un e-mail et un mot de passe à saisir. */
export function SetupPage({ onDone }: { onDone: () => void }) {
  const [code] = useState(() => new URLSearchParams(window.location.search).get('code') ?? '')
  const [error, setError] = useState('')
  const create = async (values: FormValues) => {
    setError('')
    try {
      await api.post('/setup', { ...values, code: code || values.code })
      window.history.replaceState(null, '', '/')
      onDone()
    } catch (failure) {
      setError((failure as Error).message)
    }
  }
  return (
    <AuthLayout title="Créez votre compte administrateur">
      <Card>
        <CardContent>
          <Form onSubmit={create}>
            {!code && <TextInput label="Code d'installation" name="code" required autoFocus />}
            <TextInput label="Adresse e-mail" name="email" type="email" autoComplete="username" required autoFocus={!!code} />
            <TextInput
              label="Mot de passe"
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={12}
              hint="12 caractères au moins."
              required
            />
            {error && (
              <Alert variant="destructive">
                <CircleAlert />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <SubmitButton size="lg">Créer le compte</SubmitButton>
          </Form>
        </CardContent>
      </Card>
    </AuthLayout>
  )
}
