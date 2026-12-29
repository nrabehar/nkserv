import { useState } from 'react'
import { api } from '@/api/client'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { runAction } from '@/lib/feedback'

/** Reprend l'adresse déjà saisie dans le formulaire de connexion : rien à retaper. */
export function ForgotPassword() {
  const { data } = useResource<{ email: boolean }>('/auth/providers')
  const [sent, setSent] = useState(false)
  if (!data?.email)
    return <p className="text-muted-foreground text-center text-xs">Mot de passe oublié ? Demandez à votre administrateur.</p>
  if (sent)
    return (
      <p role="status" className="text-muted-foreground text-center text-xs">
        Si un compte existe à cette adresse, un lien vient de partir. Il reste valable 1 heure.
      </p>
    )
  const send = () => {
    const input = document.querySelector<HTMLInputElement>('input[name=email]')
    if (!input?.value || !input.checkValidity()) return void input?.reportValidity()
    void runAction(async () => {
      await api.post('/auth/forgot', { email: input.value })
      setSent(true)
    })
  }
  return (
    <Button type="button" variant="link" size="sm" className="text-muted-foreground w-full" onClick={send}>
      Mot de passe oublié ?
    </Button>
  )
}
