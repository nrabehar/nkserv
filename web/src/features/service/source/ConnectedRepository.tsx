import { Plus } from 'lucide-react'
import { type ReactNode, useId, useState } from 'react'
import type { ServiceDetail } from '@/api/types'
import { Combo } from '@/components/common/Combo'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { connectUrl } from '@/features/account/GithubConnect'
import { BranchInput } from '@/features/repository/BranchInput'
import { useBranches } from '@/features/repository/useBranches'
import { useResource } from '@/hooks/useResource'
import { href } from '@/hooks/useRoute'
import { bare, type RepositoryOrigin } from './origins.ts'

/** Deux champs côte à côte dès que la place le permet. */
export const PAIR = 'grid gap-4 @xl:grid-cols-2'

type Repository = { name: string; url: string; private: boolean }

/** Compte, dépôt, branche : trois listes, rien à recopier. */
type Props = { service: ServiceDetail; repository: RepositoryOrigin; folder: ReactNode }

export function ConnectedRepository({ service, repository, folder }: Props) {
  const id = useId()
  const accounts = repository.connections!.filter((entry) => entry.provider === repository.origin)
  const saved = accounts.find((entry) => entry.id === repository.saved?.id)
  const [picked, setAccount] = useState<string>()
  const account = accounts.find((entry) => entry.id === picked) ?? saved ?? accounts[0]!
  const { data, error } = useResource<Repository[]>(`/git/connections/${account.id}/repositories`)

  const savedUrl = saved?.id === account.id ? (service.config.url ?? '') : ''
  // Un choix ne vaut que pour le compte où il a été fait.
  const [choice, setChoice] = useState({ account: '', url: '', branch: '' })
  const chosen = choice.account === account.id ? choice : { url: savedUrl, branch: savedUrl ? (service.config.branch ?? '') : '' }
  const { url } = chosen
  const found = useBranches(url, '', account.id)
  const choose = (next: { url: string; branch: string }) => setChoice({ account: account.id, ...next })

  const options = (data ?? []).map((entry) => ({ value: entry.url, label: entry.name }))
  const listed = options.find((option) => bare(option.value) === bare(url))
  if (url && !listed) options.unshift({ value: url, label: new URL(url).pathname.slice(1) })
  // Renvoyer un compte déjà enregistré reposerait son webhook.
  const changed = bare(url) !== bare(savedUrl) || (account.app && service.connectionId !== account.id)
  return (
    <div className="grid gap-4">
      <input type="hidden" name="connectionId" value={url && changed ? account.id : ''} />
      {accounts.length > 1 && (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-account`}>Compte</Label>
          <Combo
            id={`${id}-account`}
            value={account.id}
            onChange={setAccount}
            options={accounts.map((entry) => ({
              value: entry.id,
              label: entry.appName ? `${entry.login} · ${entry.appName}` : entry.login,
            }))}
          />
        </div>
      )}
      <div className="grid gap-2">
        <Label htmlFor={`${id}-repository`}>Dépôt {!data && !error && <Spinner />}</Label>
        <Combo
          key={account.id}
          id={`${id}-repository`}
          name="url"
          value={listed?.value ?? url}
          onChange={(next) => choose({ url: next, branch: '' })}
          options={options}
          placeholder={data ? 'Choisir un dépôt' : 'Lecture des dépôts…'}
        />
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <Button
          variant="link"
          size="sm"
          className="text-muted-foreground h-auto justify-self-start p-0"
          nativeButton={false}
          render={<a href={account.app ? connectUrl(`service/${service.id}`, true) : href('integrations', 'depots')} />}
        >
          <Plus /> {account.app ? 'Dépôt absent, ou autre compte' : 'Autre compte'}
        </Button>
      </div>
      {url && (
        <div className={PAIR}>
          <BranchInput
            {...found}
            value={chosen.branch || found.defaultBranch || ''}
            onChange={(branch) => choose({ url, branch })}
          />
          {folder}
        </div>
      )}
    </div>
  )
}
