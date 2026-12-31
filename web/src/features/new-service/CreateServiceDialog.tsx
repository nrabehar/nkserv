import { useState, useSyncExternalStore } from 'react'
import { api } from '@/api/client'
import type { Project } from '@/api/types'
import { Form, SelectInput, SlugInput, SubmitButton } from '@/components/common/Form'
import { Loading } from '@/components/common/Loading'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useResource } from '@/hooks/useResource'
import { href, navigate } from '@/hooks/useRoute'
import { randomSecret, uniqueName } from '@/lib/suggest'
import { createRequests, type CreateRequest } from './create-service.ts'
import { ENGINES } from './presets.ts'
import { TemplateGrid } from './TemplateGrid.tsx'
import type { Template } from './templates.ts'

const TITLES = { application: 'Nouvelle application', database: 'Nouvelle base de données', compose: 'Nouveau Compose' }
const close = () => createRequests.set(undefined)

/** À monter une fois. Créer ne déploie pas : tout le reste se règle dans le service. */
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

/** Ce que le serveur reçoit : le nom et le type, plus ce que le modèle choisi impose. */
function payload({ type, template }: CreateRequest, engine: string, version: string) {
  if (template?.kind === 'compose')
    // Un seul mot de passe par pile : ses services doivent s'accorder.
    return { kind: 'compose', compose: template.text.replaceAll('__SECRET__', randomSecret()) }
  if (template?.kind === 'image') {
    const { image, port, memoryMb, volume } = template
    return { kind: 'image', image, port, memoryMb, cpu: 0.25, volumes: volume ? [{ name: 'data', path: volume }] : [] }
  }
  if (type === 'database' || template?.kind === 'database') return { kind: 'database', engine, version, cpu: 0.25, memoryMb: 256 }
  return type === 'compose' ? { kind: 'compose' } : { kind: 'git', cpu: 0.25, memoryMb: 256 }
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
  if (!place)
    return (
      <>
        <p className="text-muted-foreground text-sm">Un service appartient à un projet. Créez d'abord le projet.</p>
        <Button className="justify-self-end" nativeButton={false} render={<a href={href('projets')} onClick={close} />}>
          Aller aux projets
        </Button>
      </>
    )
  const taken = place.project.services.filter((service) => service.environmentId === place.value).map((s) => s.name)
  const name = typed ?? uniqueName(baseName(request, engine), taken)
  return (
    <Form
      onSubmit={async () => {
        const { id } = await api.post<{ id: string }>(`/projects/${place.project.id}/services`, {
          ...payload(request, engine, version),
          name,
          environmentId: place.value,
          deploy: false,
        })
        close()
        navigate('service', id)
      }}
    >
      {request.type === 'database' && !request.template && (
        <SelectInput label="Moteur" options={ENGINES} value={engine} onValueChange={setEngine} />
      )}
      {(request.type === 'database' || request.template?.kind === 'database') && (
        <SelectInput
          label="Version"
          hint="Elle ne change plus ensuite : pour en changer, créer une base et y importer les données."
          options={versions.map((value) => ({ value, label: value }))}
          value={version}
          onValueChange={setVersion}
        />
      )}
      <SlugInput autoFocus value={name} onChange={(event) => setName(event.target.value)} />
      {!request.environmentId && (
        <SelectInput label="Projet et environnement" options={places} value={place.value} onValueChange={setPlace} />
      )}
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={close}>
          Annuler
        </Button>
        <SubmitButton>Créer</SubmitButton>
      </DialogFooter>
    </Form>
  )
}
