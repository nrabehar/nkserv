import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import { SwitchInput, TextInput } from '@/components/common/Form'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { notify, runAction } from '@/lib/feedback'

type Status = { app: { name: string; htmlUrl: string; webhooks: boolean } | null; canCreate: boolean; reachable: boolean }

const OUTCOMES: Record<string, string> = {
  connecte: 'Compte GitHub connecté. Choisissez un dépôt.',
  attente: 'Demande envoyée. Un propriétaire de l’organisation doit l’accepter, puis recommencez.',
  refuse: 'GitHub n’a rien connecté. Recommencez depuis ce bouton.',
  echec: 'GitHub a refusé la demande. Réessayez dans un instant.',
  absente: 'L’application GitHub n’est pas encore créée.',
}

/** Annonce une fois le résultat rapporté par le retour de GitHub, puis nettoie l'adresse. */
export function useGithubOutcome() {
  useEffect(() => {
    const url = new URL(window.location.href)
    const outcome = url.searchParams.get('github')
    if (!outcome) return
    url.searchParams.delete('github')
    window.history.replaceState(null, '', url)
    if (OUTCOMES[outcome]) notify(OUTCOMES[outcome])
  }, [])
}

/** GitHub crée l'application à partir de ce formulaire : personne ne recopie de clé ni de jeton. */
async function createApp(organization: string, returnTo?: string) {
  const { action, manifest } = await api.post<{ action: string; manifest: string }>('/admin/github-app/manifest', {
    organization,
    returnTo,
  })
  const form = document.createElement('form')
  form.method = 'post'
  form.action = action
  const field = document.createElement('input')
  field.type = 'hidden'
  field.name = 'manifest'
  field.value = manifest
  form.append(field)
  document.body.append(form)
  form.submit()
}

/** `returnTo` : l'écran où revenir après GitHub. */
export const connectUrl = (returnTo?: string, more = false) =>
  `/api/git/github/connect?${new URLSearchParams({ ...(more ? { ajouter: '1' } : {}), ...(returnTo ? { retour: returnTo } : {}) })}`

/** Un seul bouton : la première fois, GitHub crée aussi l'application de la plateforme. */
export function GithubConnect({ returnTo, more }: { returnTo?: string; more?: boolean }) {
  const { data } = useResource<Status>('/git/github')
  const [forOrganization, setForOrganization] = useState(false)
  const [organization, setOrganization] = useState('')
  if (!data) return null
  if (data.app)
    return (
      <div className="grid justify-items-start gap-2">
        <Button nativeButton={false} render={<a href={connectUrl(returnTo, more)} />}>
          {more ? 'Ajouter un compte ou des dépôts' : 'Connecter GitHub'}
        </Button>
        <p className="text-muted-foreground text-xs">
          GitHub vous demande quels dépôts partager.{' '}
          {data.app.webhooks
            ? 'Chaque push déploie ensuite tout seul.'
            : 'Le déploiement à chaque push demande une plateforme accessible depuis Internet.'}
        </p>
      </div>
    )
  if (!data.canCreate)
    return (
      <p className="text-muted-foreground text-sm">
        L’administrateur de la plateforme doit d’abord connecter GitHub une fois. En attendant, « Adresse Git publique » accepte
        une adresse.
      </p>
    )
  return (
    <div className="grid justify-items-start gap-3">
      <Button
        disabled={forOrganization && !organization.trim()}
        onClick={() => runAction(() => createApp(forOrganization ? organization.trim() : '', returnTo))}
      >
        Connecter GitHub
      </Button>
      <p className="text-muted-foreground text-xs">
        GitHub propose de créer l’application de la plateforme, puis demande quels dépôts partager. Validez les deux écrans : rien
        à copier.
        {!data.reachable && ' Cette adresse n’est pas accessible depuis Internet : un push ne déploiera pas tout seul.'}
      </p>
      <details className="w-full text-sm">
        <summary className="text-muted-foreground cursor-pointer text-xs">Créer l’application dans une organisation</summary>
        <div className="grid gap-3 pt-3">
          <SwitchInput label="Au nom d’une organisation" checked={forOrganization} onCheckedChange={setForOrganization} />
          {forOrganization && (
            <TextInput
              label="Organisation GitHub"
              name="organization"
              value={organization}
              onChange={(event) => setOrganization(event.target.value)}
            />
          )}
        </div>
      </details>
    </div>
  )
}
