import { KeyRound, ShieldOff } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import type { AdminUser } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { SecretValue } from '@/components/common/SecretValue'
import { Button } from '@/components/ui/button'
import { notify, runAction } from '@/lib/feedback'
import { randomSecret } from '@/lib/suggest'

/** Personne enfermée dehors : un mot de passe généré à transmettre, ou le retrait du second facteur. */
export function AccessSection({ user, reload }: { user: AdminUser; reload: () => Promise<void> }) {
  const [password, setPassword] = useState('')
  const path = `/admin/users/${user.id}/access`

  const resetPassword = async () => {
    const accepted = await confirm({
      title: 'Générer un nouveau mot de passe ?',
      description: `L'ancien cessera de fonctionner. Les sessions et les jetons d'API de ${user.email} seront fermés.`,
      actionLabel: 'Générer',
    })
    const next = randomSecret(20)
    if (accepted && (await runAction(() => api.post(path, { password: next })))) setPassword(next)
  }

  const disableTotp = async () => {
    const accepted = await confirm({
      title: 'Retirer la double authentification ?',
      description: `${user.email} se connectera avec son seul mot de passe. Vérifiez d'abord son identité.`,
      actionLabel: 'Retirer',
      destructive: true,
    })
    if (accepted && (await runAction(() => api.post(path, { disableTotp: true })))) {
      notify('Double authentification retirée')
      await reload()
    }
  }

  return (
    <section className="grid gap-3">
      <div>
        <h3 className="text-sm font-medium">Accès au compte</h3>
        <p className="text-muted-foreground text-xs">Double authentification {user.totp ? 'activée' : 'inactive'}.</p>
      </div>
      {password && (
        <>
          <SecretValue value={password} label="Mot de passe à transmettre" secret />
          <p className="text-muted-foreground text-xs">
            Mot de passe à transmettre. Copiez-le maintenant, il ne sera plus affiché.
          </p>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={resetPassword}>
          <KeyRound />
          Nouveau mot de passe
        </Button>
        {user.totp && (
          <Button variant="outline" onClick={disableTotp}>
            <ShieldOff />
            Retirer la double authentification
          </Button>
        )}
      </div>
    </section>
  )
}
