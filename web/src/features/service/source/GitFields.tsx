import { type ReactNode, useState } from 'react'
import type { ServiceDetail } from '@/api/types'
import { TextInput } from '@/components/common/Form'
import { PasteButton } from '@/components/common/PasteButton'
import { PickInput } from '@/components/common/PickInput'
import { BranchInput } from '@/features/repository/BranchInput'
import { useBranches } from '@/features/repository/useBranches'
import { ConnectAccount } from './ConnectAccount.tsx'
import { ConnectedRepository, PAIR } from './ConnectedRepository.tsx'
import type { RepositoryOrigin } from './origins.ts'

const FOLDERS = ['.', 'app', 'web', 'api'].map((value) => ({ value, label: value === '.' ? 'Racine' : value }))

type Props = { service: ServiceDetail; repository: RepositoryOrigin }

/** Vrai quand un dépôt peut être choisi : un compte est connecté, ou l'adresse se saisit. */
export const canPick = ({ origin, connections }: RepositoryOrigin) =>
  origin === 'url' || !!connections?.some((entry) => entry.provider === origin)

/** Le dépôt et la branche. Pour un fichier Compose, la construction vient du fichier. */
export function GitFields({ service, repository, compose }: Props & { compose?: boolean }) {
  if (!canPick(repository)) return <ConnectAccount service={service} repository={repository} />
  const folder = compose ? null : <FolderInput service={service} />
  return (
    <div className="grid gap-4">
      {repository.origin === 'url' ? (
        <RepositoryAddress service={service} folder={folder} />
      ) : (
        <ConnectedRepository key={repository.origin} service={service} repository={repository} folder={folder} />
      )}
    </div>
  )
}

/** Pour un dépôt public, ou une forge sans compte connecté. */
function RepositoryAddress({ service, folder }: Pick<Props, 'service'> & { folder: ReactNode }) {
  const { config } = service
  const [url, setUrl] = useState(config.url ?? '')
  const [branch, setBranch] = useState(config.branch ?? '')
  const [token, setToken] = useState('')
  const found = useBranches(url, token)
  const change = (next: string) => {
    setUrl(next)
    // Une branche choisie pour un autre dépôt ne vaut plus.
    setBranch('')
  }
  return (
    <>
      <input type="hidden" name="gitToken" value={token} />
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
        <TextInput
          label="Adresse du dépôt"
          name="url"
          type="url"
          required
          value={url}
          onChange={(event) => change(event.target.value)}
          placeholder="https://github.com/equipe/projet"
        />
        <PasteButton onPaste={change} />
      </div>
      <div className={PAIR}>
        <BranchInput {...found} value={branch || found.defaultBranch || (found.loading ? '' : 'main')} onChange={setBranch} />
        {folder}
      </div>
      <details>
        <summary className="cursor-pointer text-sm">Dépôt privé</summary>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 pt-3">
          <TextInput
            label={service.hasGitToken ? "Remplacer le jeton d'accès" : "Jeton d'accès"}
            type="password"
            autoComplete="off"
            value={token}
            onChange={(event) => setToken(event.target.value)}
          />
          <PasteButton onPaste={setToken} />
        </div>
      </details>
    </>
  )
}

/** À côté de la branche : la partie du dépôt à construire. */
function FolderInput({ service: { config } }: Pick<Props, 'service'>) {
  return (
    <PickInput
      label="Dossier"
      name="root"
      options={FOLDERS}
      defaultValue={config.root ?? '.'}
      custom={{ placeholder: 'chemin' }}
      hint="La partie du dépôt à construire."
    />
  )
}
