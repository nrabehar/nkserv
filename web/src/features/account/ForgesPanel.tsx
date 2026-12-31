import { GitBranch, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import { confirm } from '@/components/common/confirm'
import { byText, ListView } from '@/components/common/ListView'
import { Panel } from '@/components/common/Panel'
import { PickInput } from '@/components/common/PickInput'
import { Button } from '@/components/ui/button'
import { GithubConnect } from '@/features/account/GithubConnect'
import { TokenConnect } from '@/features/account/TokenConnect'
import { useResource } from '@/hooks/useResource'
import { runAction } from '@/lib/feedback'

type Connection = { id: string; provider: 'github' | 'gitlab'; baseUrl: string; login: string; appName: string; app: boolean }

const PROVIDERS = [
  { value: 'github', label: 'GitHub' },
  { value: 'gitlab', label: 'GitLab' },
]
export function ForgesPanel() {
  const { data, reload } = useResource<Connection[]>('/git/connections')
  const [provider, setProvider] = useState<'github' | 'gitlab'>('github')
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
            search={(connection) => `${connection.login} ${connection.appName} ${connection.baseUrl}`}
            empty={{ icon: GitBranch, title: 'Aucun compte' }}
            filters={[{ label: 'Forge', options: PROVIDERS, match: (connection, value) => connection.provider === value }]}
            sorts={[{ label: 'Par compte', compare: byText((connection) => connection.login) }]}
          >
            {(shown) => (
              <ul className="divide-y">
                {shown.map((connection) => (
                  <li key={connection.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <span className="font-medium">{connection.login}</span>
                    <span className="text-muted-foreground text-xs break-all">
                      {connection.appName || new URL(connection.baseUrl).host}
                    </span>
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
        <GithubConnect more={data?.some((connection) => connection.app)} />
        <details>
          <summary className="cursor-pointer text-sm">GitLab, ou GitHub avec un jeton</summary>
          <div className="pt-3">
            <div className="grid gap-4">
              <PickInput
                label="Forge"
                options={PROVIDERS}
                value={provider}
                onValueChange={(value) => setProvider(value as 'github' | 'gitlab')}
              />
              <TokenConnect key={provider} provider={provider} onConnected={reload} />
            </div>
          </div>
        </details>
      </div>
    </Panel>
  )
}
