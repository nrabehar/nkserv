import { GitBranch, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import { confirm } from '@/components/common/confirm'
import { Form, SubmitButton, TextInput } from '@/components/common/Form'
import { byText, ListView } from '@/components/common/ListView'
import { Panel } from '@/components/common/Panel'
import { PasteButton } from '@/components/common/PasteButton'
import { PickInput } from '@/components/common/PickInput'
import { Button } from '@/components/ui/button'
import { GithubConnect, useGithubOutcome } from '@/features/account/GithubConnect'
import { useResource } from '@/hooks/useResource'
import { notify, runAction } from '@/lib/feedback'

type Connection = { id: string; provider: 'github' | 'gitlab'; baseUrl: string; login: string }

const PROVIDERS = [
  { value: 'github', label: 'GitHub' },
  { value: 'gitlab', label: 'GitLab' },
]
const TOKEN_PAGES = {
  github: {
    url: 'https://github.com/settings/tokens/new?scopes=repo,admin:repo_hook&description=nkserv',
    scopes: 'repo et admin:repo_hook',
  },
  gitlab: { url: 'https://gitlab.com/-/user_settings/personal_access_tokens?name=nkserv&scopes=api', scopes: 'api' },
}

export function ForgesPanel() {
  const { data, reload } = useResource<Connection[]>('/git/connections')
  const [provider, setProvider] = useState<'github' | 'gitlab'>('github')
  const [token, setToken] = useState('')
  useGithubOutcome()
  const remove = async (connection: Connection) => {
    const accepted = await confirm({
      title: 'Retirer cette connexion ?',
      description: 'Les services déjà créés gardent leur accès au dépôt.',
      actionLabel: 'Retirer',
      destructive: true,
    })
    if (accepted && (await runAction(() => api.delete(`/git/connections/${connection.id}`)))) await reload()
  }
  return (
    <Panel title="GitHub et GitLab">
      <div className="grid gap-4">
        {!!data?.length && (
          <ListView
            compact
            items={data}
            itemKey={(connection) => connection.id}
            search={(connection) => `${connection.login} ${connection.baseUrl}`}
            empty={{ icon: GitBranch, title: 'Aucun compte' }}
            filters={[{ label: 'Forge', options: PROVIDERS, match: (connection, value) => connection.provider === value }]}
            sorts={[{ label: 'Par compte', compare: byText((connection) => connection.login) }]}
          >
            {(shown) => (
              <ul className="divide-y">
                {shown.map((connection) => (
                  <li key={connection.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <span className="font-medium">{connection.login}</span>
                    <span className="text-muted-foreground text-xs break-all">{new URL(connection.baseUrl).host}</span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="ml-auto"
                      aria-label={`Retirer ${connection.login}`}
                      onClick={() => remove(connection)}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </ListView>
        )}
        <GithubConnect />
        <details>
          <summary className="cursor-pointer text-sm">GitLab, ou GitHub avec un jeton</summary>
          <div className="pt-3">
            <Form
              onSubmit={async (values) => {
                await api.post('/git/connections', values)
                notify('Compte connecté')
                setToken('')
                await reload()
              }}
            >
              <PickInput
                label="Forge"
                name="provider"
                options={PROVIDERS}
                value={provider}
                onValueChange={(value) => setProvider(value as 'github' | 'gitlab')}
              />
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
                <TextInput
                  label="Jeton d’accès personnel"
                  name="token"
                  type="password"
                  autoComplete="off"
                  required
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                />
                <PasteButton onPaste={setToken} />
              </div>
              <p className="text-muted-foreground text-xs">
                <a className="underline" href={TOKEN_PAGES[provider].url} target="_blank" rel="noreferrer">
                  Créer le jeton
                </a>{' '}
                avec les droits {TOKEN_PAGES[provider].scopes}.
              </p>
              <details>
                <summary className="cursor-pointer text-xs">Serveur auto-hébergé</summary>
                <TextInput className="mt-2" label="Adresse" name="baseUrl" type="url" placeholder="https://git.exemple.org" />
              </details>
              <SubmitButton className="justify-self-end">Connecter</SubmitButton>
            </Form>
          </div>
        </details>
      </div>
    </Panel>
  )
}
