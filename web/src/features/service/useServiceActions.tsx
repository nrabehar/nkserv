import { useState } from 'react'
import { api } from '@/api/client'
import type { Project, ServiceSummary } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { Form, SelectInput, SlugInput, SubmitButton } from '@/components/common/Form'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useResource } from '@/hooks/useResource'
import { navigate, useRoute } from '@/hooks/useRoute'
import { notify, runAction } from '@/lib/feedback'

type Target = Pick<ServiceSummary, 'id' | 'name' | 'projectId' | 'environmentId'>
type Asked = { kind: 'duplicate' | 'move'; service: Target }

/** Les gestes sur un service, les mêmes dans son en-tête et au clic droit sur sa carte. */
export function useServiceActions(reload: () => Promise<unknown>) {
  const [asked, setAsked] = useState<Asked>()
  const { page, params } = useRoute()
  const request = async (service: Target, action: 'start' | 'stop' | 'restart', done: string) => {
    await runAction(() => api.post(`/services/${service.id}/${action}`), `${service.name} : ${done}`)
    await reload()
  }
  return {
    start: (service: Target) => request(service, 'start', 'démarré'),
    restart: (service: Target) => request(service, 'restart', 'redémarré'),
    stop: async (service: Target) => {
      const accepted = await confirm({
        title: `Arrêter ${service.name} ?`,
        description: "Il ne répondra plus jusqu'au redémarrage. Les données sont conservées.",
        actionLabel: 'Arrêter',
        destructive: true,
      })
      if (accepted) await request(service, 'stop', 'arrêté')
    },
    /** Renvoie l'identifiant du déploiement lancé, ou rien. */
    deploy: async (service: Target) => {
      let deployment: string | undefined
      await runAction(async () => {
        deployment = (await api.post<{ id: string }>(`/services/${service.id}/deploy`)).id
      }, `${service.name} : déploiement lancé`)
      await reload()
      return deployment
    },
    /** Relie une base et une application, quel que soit le sens du geste. */
    link: async (one: Pick<ServiceSummary, 'id' | 'kind'>, other: Pick<ServiceSummary, 'id' | 'kind'>) => {
      const [app, database] = one.kind === 'database' ? [other, one] : [one, other]
      await runAction(async () => {
        const done = await api.post<{ variable: string; deployment: string | null }>(`/services/${app.id}/link`, {
          databaseId: database.id,
        })
        notify(`Reliée par ${done.variable}${done.deployment ? ' : l’application redémarre avec' : ''}`)
      })
      await reload()
    },
    remove: async (service: Target) => {
      const accepted = await confirm({
        title: `Supprimer ${service.name} ?`,
        description: 'Le service, ses volumes et ses sauvegardes seront effacés. Cette action est définitive.',
        actionLabel: 'Supprimer définitivement',
        destructive: true,
        acknowledge: 'Je comprends que les données seront effacées.',
      })
      if (!accepted) return
      if (await runAction(() => api.delete(`/services/${service.id}?volumes=supprimer`), 'Service supprimé')) {
        if (page === 'service' && params[0] === service.id) navigate('projet', service.projectId, service.environmentId)
        await reload()
      }
    },
    duplicate: (service: Target) => setAsked({ kind: 'duplicate', service }),
    move: (service: Target) => setAsked({ kind: 'move', service }),
    dialog: (
      <Dialog open={!!asked} onOpenChange={(open) => !open && setAsked(undefined)}>
        <DialogContent>
          {asked && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {asked.kind === 'move' ? 'Déplacer' : 'Dupliquer'} {asked.service.name}
                </DialogTitle>
              </DialogHeader>
              {asked.kind === 'move' ? (
                <Move
                  service={asked.service}
                  done={async () => {
                    setAsked(undefined)
                    await reload()
                  }}
                />
              ) : (
                <Duplicate
                  service={asked.service}
                  done={async (id) => {
                    setAsked(undefined)
                    await reload()
                    navigate('service', id)
                  }}
                />
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    ),
  }
}

function Move({ service, done }: { service: Target; done: () => Promise<void> }) {
  const { data: projects } = useResource<Project[]>('/projects')
  const options = (projects?.find((project) => project.id === service.projectId)?.environments ?? [])
    .filter((environment) => environment.id !== service.environmentId)
    .map((environment) => ({ value: environment.id, label: environment.name }))
  if (!options.length)
    return <p className="text-muted-foreground text-sm">Ce projet n'a qu'un environnement. Ajoutez-en un dans ses réglages.</p>
  return (
    <Form
      onSubmit={async ({ environmentId }) => {
        await api.post(`/services/${service.id}/move`, { environmentId })
        notify('Service déplacé')
        await done()
      }}
    >
      <p className="text-muted-foreground text-sm">Un service en marche est redéployé.</p>
      <SelectInput label="Environnement" name="environmentId" options={options} />
      <SubmitButton className="justify-self-end">Déplacer</SubmitButton>
    </Form>
  )
}

function Duplicate({ service, done }: { service: Target; done: (id: string) => Promise<void> }) {
  const [name, setName] = useState(`${service.name}-copie`)
  return (
    <Form
      onSubmit={async () => {
        const { id } = await api.post<{ id: string }>(`/services/${service.id}/duplicate`, { name })
        notify('Service dupliqué')
        await done(id)
      }}
    >
      <p className="text-muted-foreground text-sm">Même source et mêmes réglages, sans les données.</p>
      <SlugInput value={name} onChange={(event) => setName(event.target.value)} />
      <SubmitButton className="justify-self-end">Dupliquer</SubmitButton>
    </Form>
  )
}
