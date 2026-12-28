import { CircleAlert } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import { Form, type FormValues, SubmitButton, TextInput } from '@/components/common/Form'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Card, CardContent } from '@/components/ui/card'

const CODE_REQUIRED = 'code_requis'

export function LoginPage({ onLogin }: { onLogin: () => void }) {
  const [needsCode, setNeedsCode] = useState(false)
  const [error, setError] = useState('')
  const login = async (values: FormValues) => {
    setError('')
    try {
      await api.post('/login', values)
      onLogin()
    } catch (failure) {
      const { message } = failure as Error
      if (message === CODE_REQUIRED) setNeedsCode(true)
      else setError(message)
    }
  }
  return (
    <main className="grid min-h-dvh place-items-center bg-[radial-gradient(var(--border)_1px,transparent_1px)] bg-size-[22px_22px] p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="space-y-2 text-center">
          <span className="bg-primary text-primary-foreground mx-auto grid size-11 place-items-center rounded-xl font-mono text-lg">
            nk
          </span>
          <h1 className="text-2xl font-semibold tracking-tight">Connexion à nkserv</h1>
          <p className="text-muted-foreground text-sm">Déployez vos applications dans les limites de votre offre.</p>
        </div>
        <Card>
          <CardContent>
            <Form onSubmit={login}>
              <TextInput label="Adresse e-mail" name="email" type="email" autoComplete="username" required autoFocus />
              <TextInput label="Mot de passe" name="password" type="password" autoComplete="current-password" required />
              {needsCode && (
                <TextInput
                  label="Code à 6 chiffres"
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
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
        <p className="text-muted-foreground text-center text-xs">Mot de passe oublié ? Demandez à votre administrateur.</p>
      </div>
    </main>
  )
}
