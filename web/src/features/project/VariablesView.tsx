import { GitCompare } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import { EnvEditor } from '@/components/common/EnvEditor'
import { Loading } from '@/components/common/Loading'
import { BarePanel, Panel } from '@/components/common/Panel'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { useResource } from '@/hooks/useResource'
import { envError, parseEnv, stringifyEnv } from '@/lib/env-file'
import { runAction } from '@/lib/feedback'
import { CompareVariables } from './CompareVariables.tsx'
import type { ViewProps } from './ProjectPage.tsx'

/** Un seul éditeur à l'écran : l'environnement choisi, ou ce que tout le projet partage. */
export function VariablesView({ project, environment }: ViewProps) {
  const [shared, setShared] = useState(false)
  const scopes = [
    { shared: false, label: `Environnement ${environment.name}`, path: `/environments/${environment.id}/env` },
    { shared: true, label: 'Tout le projet', path: `/projects/${project.id}/env` },
  ]
  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {scopes.map((scope) => (
          <Button
            key={scope.path}
            size="sm"
            variant={scope.shared === shared ? 'secondary' : 'ghost'}
            aria-pressed={scope.shared === shared}
            onClick={() => setShared(scope.shared)}
          >
            {scope.label}
          </Button>
        ))}
        {project.environments.length > 1 && (
          <Dialog>
            <DialogTrigger render={<Button variant="outline" size="sm" className="ml-auto" />}>
              <GitCompare /> Comparer
            </DialogTrigger>
            <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-3xl">
              <DialogHeader>
                <DialogTitle>Comparer les environnements</DialogTitle>
              </DialogHeader>
              <BarePanel value={true}>
                <CompareVariables
                  key={project.environments.map((entry) => entry.id).join()}
                  environments={project.environments}
                />
              </BarePanel>
            </DialogContent>
          </Dialog>
        )}
      </div>
      {/* Les deux restent montés : changer de portée ne perd pas une saisie en cours. */}
      {scopes.map((scope) => (
        <div key={scope.path} className={scope.shared === shared ? 'flex flex-1 flex-col' : 'hidden'}>
          <Scope path={scope.path} />
        </div>
      ))}
    </div>
  )
}

function Scope({ path }: { path: string }) {
  const { data, error, reload } = useResource<{ env: Record<string, string> }>(path)
  if (!data) return <Loading error={error} onRetry={reload} />
  return <Editor path={path} env={data.env} />
}

function Editor({ path, env }: { path: string; env: Record<string, string> }) {
  const [text, setText] = useState(() => stringifyEnv(env))
  const [saved, setSaved] = useState(text)
  const save = async () => {
    if (await runAction(() => api.put(path, { env: parseEnv(text) }), 'Variables enregistrées. Redéployez pour appliquer.'))
      setSaved(text)
  }
  return (
    <Panel
      fill
      footer={
        <>
          <span className="text-muted-foreground text-xs">
            {path.startsWith('/projects')
              ? 'Données aux applications de tous les environnements.'
              : 'Elles remplacent celles du projet.'}
          </span>
          <Button onClick={save} disabled={text === saved || !!envError(text)}>
            Enregistrer
          </Button>
        </>
      }
    >
      <EnvEditor fill value={text} onChange={setText} />
    </Panel>
  )
}
