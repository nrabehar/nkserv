import { ChevronRight, Plus } from 'lucide-react'
import { useState, useSyncExternalStore } from 'react'
import { api } from '@/api/client'
import type { Project } from '@/api/types'
import { Form, SelectInput, SlugInput, SubmitButton } from '@/components/common/Form'
import { Loading } from '@/components/common/Loading'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useResource } from '@/hooks/useResource'
import { navigate } from '@/hooks/useRoute'
import { uniqueName } from '@/lib/suggest'
import { createRequests, type CreateRequest } from './create-service.ts'
import { EngineTiles } from './EngineTiles.tsx'
import { isReady, payload } from './payload.ts'
import { ENGINES } from './presets.ts'
import { TemplateGrid } from './TemplateGrid.tsx'
import type { Template } from './templates.ts'

const TITLES = { application: 'Nouvelle application', database: 'Nouvelle base de données', compose: 'Nouveau Compose' }
const close = () => createRequests.set(undefined)

/** À monter une fois. Une application se règle ensuite ; un modèle ou une base démarre aussitôt. */
export function CreateServiceDialog() {
  const request = useSyncExternalStore(createRequests.subscribe, createRequests.get)
  const choosing = request?.type === 'template' && !request.template
  return (
    <Dialog open={!!request} onOpenChange={(open) => !open && close()}>
      <DialogContent className={choosing ? 'flex max-h-[90dvh] flex-col overflow-y-auto sm:max-w-6xl' : 'sm:max-w-md'}>
        {request && (
          <>
            <DialogHeader>
              <DialogTitle>
                {choosing ? 'Choisir un modèle' : (request.template?.label ?? TITLES[request.type as keyof typeof TITLES])}
              </DialogTitle>
            </DialogHeader>
            {choosing ? (
              <TemplateGrid compact onPick={(template) => createRequests.set({ ...request, template })} />
            ) : (
              <NameForm key={`${request.type}-${request.template?.key}`} request={request} />
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

const baseName = ({ type, template }: CreateRequest, engine: string) =>
  template?.name ?? (type === 'database' ? engine : type === 'compose' ? 'pile' : 'app')

function NameForm({ request }: { request: CreateRequest }) {
  const { data: all, error, reload } = useResource<Project[]>('/projects')
  const [engine, setEngine] = useState((request.template as Template & { engine?: string })?.engine ?? 'postgres')
  const { versions } = ENGINES.find((entry) => entry.value === engine)!
  const [picked, setVersion] = useState('')
  const version = versions.includes(picked) ? picked : versions[0]!
  const [typed, setName] = useState<string>()
  const [chosen, setPlace] = useState(request.environmentId)
  if (!all) return <Loading error={error} onRetry={reload} />
  // On ne crée un service que dans ses propres projets.
  const places = all
    .filter((project) => project.role === 'owner')
    .flatMap((project) =>
      project.environments.map((environment) => ({
        value: environment.id,
        label: `${project.name} / ${environment.name}`,
        project,
      })),
    )
  const place =
    places.find((entry) => entry.value === chosen) ?? places.find((entry) => entry.project.id === request.projectId) ?? places[0]
  const taken = place?.project.services.filter((service) => service.environmentId === place.value).map((s) => s.name) ?? []
  const name = typed ?? uniqueName(baseName(request, engine), taken)
  const ready = isReady(request)
  return (
    <Form
      onSubmit={async () => {
        // Sans projet, le premier se crée tout seul.
        const projectId = place?.project.id ?? (await api.post<{ id: string }>('/projects', { name: 'mon-projet' })).id
        const { id } = await api.post<{ id: string }>(`/projects/${projectId}/services`, {
          ...payload(request, engine, version),
          name,
          environmentId: place?.value,
          address: ready,
          deploy: ready,
        })
        close()
        navigate('service', id)
      }}
    >
      {request.type === 'database' && !request.template && <EngineTiles value={engine} onChange={setEngine} />}
      <SlugInput autoFocus value={name} onChange={(event) => setName(event.target.value)} />
      {!request.environmentId && places.length > 1 && (
        <SelectInput label="Projet et environnement" options={places} value={place?.value} onValueChange={setPlace} />
      )}
      {(request.type === 'database' || request.template?.kind === 'database') && (
        <details className="group rounded-lg border">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-medium">
            <ChevronRight className="text-muted-foreground size-4 transition-transform group-open:rotate-90" />
            Avancé
            <span className="text-muted-foreground ml-auto text-xs font-normal">Version {version}</span>
          </summary>
          <div className="border-t p-3">
            <SelectInput
              label="Version"
              hint="Elle ne change plus ensuite : pour en changer, créer une base et y importer les données."
              options={versions.map((value) => ({ value, label: value }))}
              value={version}
              onValueChange={setVersion}
            />
          </div>
        </details>
      )}
      <DialogFooter>
        <SubmitButton>
          <Plus /> {ready ? 'Créer et démarrer' : 'Créer'}
        </SubmitButton>
      </DialogFooter>
    </Form>
  )
}
