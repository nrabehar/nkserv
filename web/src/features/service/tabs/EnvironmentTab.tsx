import { Rocket } from 'lucide-react'
import { useState } from 'react'
import type { Project } from '@/api/types'
import { EnvEditor } from '@/components/common/EnvEditor'
import { Panel } from '@/components/common/Panel'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { envError, parseEnv, stringifyEnv } from '@/lib/env-file'
import { runAction } from '@/lib/feedback'
import { Inherited } from '../Inherited.tsx'
import type { TabProps } from '../ServicePage.tsx'

export function EnvironmentTab({ service, save }: TabProps) {
  const { data: projects } = useResource<Project[]>('/projects')
  // Une modification en cours ne doit pas être écrasée par le rafraîchissement.
  const [text, setText] = useState(() => stringifyEnv(service.env))
  const [saved, setSaved] = useState(text)
  const dirty = text !== saved
  const error = envError(text)
  const databases = projects
    ?.find((project) => project.id === service.projectId)
    ?.services.filter(
      (other) => other.kind === 'database' && other.id !== service.id && other.environmentId === service.environmentId,
    )
  const submit = (deploy: boolean) =>
    runAction(async () => {
      await save({ env: parseEnv(text) }, deploy)
      setSaved(text)
    })
  return (
    <Panel
      footer={
        <>
          <span className="text-muted-foreground text-xs">
            {service.kind === 'git'
              ? "Appliquées au prochain déploiement. Lues avec ARG dans un Dockerfile, elles restent dans l'historique de l'image."
              : 'Appliquées au prochain déploiement.'}
          </span>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant={service.configured ? 'outline' : 'default'}
              onClick={() => submit(false)}
              disabled={!dirty || !!error}
            >
              Enregistrer
            </Button>
            {service.configured && (
              <Button onClick={() => submit(true)} disabled={!dirty || !!error}>
                <Rocket /> Enregistrer et déployer
              </Button>
            )}
          </div>
        </>
      }
    >
      <EnvEditor
        value={text}
        onChange={setText}
        databases={databases}
        actions={service.access === 'owner' && service.kind !== 'database' && <Inherited service={service} own={text} />}
      />
    </Panel>
  )
}
