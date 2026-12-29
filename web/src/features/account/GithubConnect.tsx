import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import { SwitchInput, TextInput } from '@/components/common/Form'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { notify, runAction } from '@/lib/feedback'

type Status = { app: { name: string; htmlUrl: string; webhooks: boolean } | null; canCreate: boolean; reachable: boolean }

const OUTCOMES: Record<string, string> = {
  cree: 'Application GitHub créée. Vous pouvez connecter votre compte.',
  connecte: 'Compte GitHub connecté',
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
async function createApp(organization: string) {
  const { action, manifest } = await api.post<{ action: string; manifest: string }>('/admin/github-app/manifest', {
    organization,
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

export function GithubConnect() {
  const { data } = useResource<Status>('/git/github')
  const [forOrganization, setForOrganization] = useState(false)
  const [organization, setOrganization] = useState('')
  if (!data) return null
  if (data.app)
    return (
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button nativeButton={false} render={<a href="/api/git/github/connect" />}>
            Connecter GitHub
          </Button>
          <Button variant="ghost" nativeButton={false} render={<a href="/api/git/github/connect?ajouter=1" />}>
            Ajouter un compte ou des dépôts
          </Button>
        </div>
        <p className="text-muted-foreground text-xs">
          GitHub vous demande quels dépôts partager.{' '}
          {data.app.webhooks
            ? 'Chaque push déploie ensuite tout seul.'
            : 'Le déploiement à chaque push demande une plateforme accessible depuis Internet.'}
        </p>
      </div>
    )
  if (!data.canCreate) return <p className="text-muted-foreground text-sm">L’administrateur doit d’abord activer GitHub.</p>
  return (
    <div className="grid gap-3">
      <p className="text-muted-foreground text-sm">
        Une seule fois pour toute la plateforme. GitHub crée l’application et renvoie les clés à nkserv.
      </p>
      <SwitchInput label="Au nom d’une organisation" checked={forOrganization} onCheckedChange={setForOrganization} />
      {forOrganization && (
        <TextInput
          label="Organisation GitHub"
          name="organization"
          value={organization}
          onChange={(event) => setOrganization(event.target.value)}
        />
      )}
      {!data.reachable && (
        <p className="text-muted-foreground text-xs">
          Cette adresse n’est pas accessible depuis Internet : les dépôts seront listés, mais un push ne déploiera pas.
        </p>
      )}
      <Button
        className="justify-self-start"
        disabled={forOrganization && !organization.trim()}
        onClick={() => runAction(() => createApp(forOrganization ? organization.trim() : ''))}
      >
        Créer l’application GitHub
      </Button>
    </div>
  )
}
