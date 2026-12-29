import { Settings2 } from 'lucide-react'
import { useState } from 'react'
import type { Project, ServiceDetail } from '@/api/types'
import { Combo } from '@/components/common/Combo'
import { TextInput } from '@/components/common/Form'
import { OptionDialog } from '@/components/common/OptionDialog'
import { PasteButton } from '@/components/common/PasteButton'
import { PickInput } from '@/components/common/PickInput'
import { Label } from '@/components/ui/label'
import { BranchInput } from '@/features/repository/BranchInput'
import { useBranches } from '@/features/repository/useBranches'
import { useResource } from '@/hooks/useResource'
import { BUILD_MODES } from '../build-modes.ts'
import { ForgeRepositories } from './ForgeRepositories.tsx'

const FOLDERS = ['.', 'app', 'web', 'api'].map((value) => ({ value, label: value === '.' ? 'Racine' : value }))
const DOCKERFILES = ['Dockerfile', 'docker/Dockerfile', 'Dockerfile.prod'].map((value) => ({ value, label: value }))

/** Le dépôt et la branche. Pour un fichier Compose, la construction vient du fichier. */
export function GitFields({ service, compose }: { service: ServiceDetail; compose?: boolean }) {
  const { config } = service
  const [url, setUrl] = useState(config.url ?? '')
  const [branch, setBranch] = useState(config.branch ?? '')
  const [mode, setMode] = useState(config.mode ?? 'auto')
  const [root, setRoot] = useState(config.root ?? '.')
  const [dockerfile, setDockerfile] = useState(config.dockerfile ?? 'Dockerfile')
  const [token, setToken] = useState('')
  const [connectionId, setConnection] = useState('')
  const { data: projects } = useResource<Project[]>('/projects')
  const found = useBranches(url, token, connectionId)
  const known = [...new Set(projects?.flatMap((p) => p.services).flatMap((s) => (s.config.url ? [s.config.url] : [])))]
  const change = (next: string, connection = '') => {
    setUrl(next)
    setConnection(connection)
    // Une branche choisie pour un autre dépôt ne vaut plus.
    setBranch('')
  }
  return (
    <div className="grid gap-4">
      <input type="hidden" name="connectionId" value={connectionId} />
      <input type="hidden" name="gitToken" value={token} />
      {!compose && (
        <>
          <input type="hidden" name="mode" value={mode} />
          <input type="hidden" name="root" value={root} />
          <input type="hidden" name="dockerfile" value={dockerfile} />
        </>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
        <div className="grid gap-2">
          <Label htmlFor="git-url">Dépôt</Label>
          <Combo
            id="git-url"
            name="url"
            value={url}
            onChange={(next) => change(next)}
            options={known.map((repository) => ({ value: repository, label: repository }))}
            free={{ type: 'url', required: true, placeholder: 'https://github.com/equipe/projet' }}
          />
        </div>
        <PasteButton onPaste={(text) => change(text)} />
      </div>
      <BranchInput {...found} value={branch || found.defaultBranch || 'main'} onChange={setBranch} />
      <div className="flex flex-wrap gap-2">
        <ForgeRepositories url={url} onPick={change} />
        <OptionDialog label="Options du dépôt" icon={Settings2}>
          {!compose && (
            <>
              <PickInput label="Construction" options={BUILD_MODES} value={mode} onValueChange={setMode} />
              <PickInput
                label="Dossier"
                options={FOLDERS}
                value={root}
                onValueChange={setRoot}
                custom={{ placeholder: 'chemin' }}
              />
              <PickInput
                label="Dockerfile"
                options={DOCKERFILES}
                value={dockerfile}
                onValueChange={setDockerfile}
                custom={{ placeholder: 'chemin' }}
              />
            </>
          )}
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            <TextInput
              label={service.hasGitToken ? "Remplacer le jeton d'accès" : "Jeton d'accès, pour un dépôt privé hors connexion"}
              type="password"
              autoComplete="off"
              value={token}
              onChange={(event) => setToken(event.target.value)}
            />
            <PasteButton onPaste={setToken} />
          </div>
        </OptionDialog>
      </div>
    </div>
  )
}
