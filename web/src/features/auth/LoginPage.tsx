import { CircleAlert } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import { Form, type FormValues, SubmitButton, TextInput } from '@/components/common/Form'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Card, CardContent } from '@/components/ui/card'
import { AuthLayout } from './AuthLayout.tsx'
import { ForgotPassword } from './ForgotPassword.tsx'
import { GithubButton, githubRefusal } from './GithubButton.tsx'

const CODE_REQUIRED = 'code_requis'
const LAST_EMAIL = 'nkserv:email'

export function LoginPage({ onLogin }: { onLogin: () => void }) {
  const [needsCode, setNeedsCode] = useState(false)
  const [error, setError] = useState(githubRefusal)
  const [email] = useState(() => localStorage.getItem(LAST_EMAIL) ?? '')
  const login = async (values: FormValues) => {
    setError('')
    try {
      await api.post('/login', values)
      localStorage.setItem(LAST_EMAIL, values.email ?? '')
      onLogin()
    } catch (failure) {
      const { message } = failure as Error
      if (message === CODE_REQUIRED) setNeedsCode(true)
      else setError(message)
    }
  }
  return (
    <AuthLayout title="Connexion à nkserv">
      <Card>
        <CardContent>
          <Form onSubmit={login}>
            <TextInput
              label="Adresse e-mail"
              name="email"
              type="email"
              autoComplete="username"
              required
              defaultValue={email}
              autoFocus={!email}
            />
            <TextInput
              label="Mot de passe"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              autoFocus={!!email}
            />
            {needsCode && (
              <TextInput
                label="Code à 6 chiffres"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                onChange={(event) => event.target.value.length === 6 && event.target.form?.requestSubmit()}
                hint="Le code affiché par votre application d'authentification."
                required
                autoFocus
              />
            )}
            {error && (
              <Alert variant="destructive">
                <CircleAlert />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <SubmitButton size="lg">Se connecter</SubmitButton>
          </Form>
        </CardContent>
      </Card>
      <GithubButton />
      <ForgotPassword />
    </AuthLayout>
  )
}
