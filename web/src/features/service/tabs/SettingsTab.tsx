import { useState } from 'react'
import { api } from '@/api/client'
import type { Project, ServiceDetail } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { Form, SelectInput, SlugInput, SubmitButton } from '@/components/common/Form'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { navigate } from '@/hooks/useRoute'
import { formatMb, formatNumber } from '@/lib/format'
import { notify, runAction } from '@/lib/feedback'
import { ResourceAdvice } from '../ResourceAdvice.tsx'
import type { TabProps } from '../ServicePage.tsx'
import { Row, SettingList, SettingRow } from '@/components/common/SettingRow'
import { SettingsForm, toChanges } from '../SettingsForm.tsx'
import { ResourceSettings } from './ResourceSettings.tsx'
import { SleepSettings } from './SleepSettings.tsx'

/** Tout ce qui se règle rarement : une ligne par sujet, le détail à la demande. */
export function SettingsTab(props: TabProps) {
  const { service, save, reload } = props
  const { kind } = service
  const { data: projects, reload: reloadProjects } = useResource<Project[]>('/projects')
  const project = projects?.find((entry) => entry.id === service.projectId)
  const others = project?.environments.filter((environment) => environment.id !== service.environmentId) ?? []
  const sleep = service.sleepAfterMinutes
  return (
    <div className="grid gap-4">
      <ResourceAdvice service={service} reload={reload} />
      <SettingList>
        {kind !== 'compose' && (
          <SettingRow title="Ressources" summary={`${formatNumber(service.cpu, 2)} cœur, ${formatMb(service.memoryMb)}`}>
            <SettingsForm
              title="Ressources"
              description="Des plafonds que le service ne dépasse pas."
              onSubmit={(values) => save(toChanges(values))}
            >
              <ResourceSettings service={service} />
            </SettingsForm>
          </SettingRow>
        )}
        {kind !== 'database' && !!service.domains.length && (
          <SettingRow title="Mise en veille" summary={sleep ? `Après ${sleep} min sans visite` : 'Jamais'}>
            <SleepSettings service={service} reload={reload} />
          </SettingRow>
        )}
        {others.length > 0 && (
          <SettingRow title="Environnement" summary="Déplacer ce service ailleurs" action="Déplacer">
            <Move
              service={service}
              options={others.map((e) => ({ value: e.id, label: e.name }))}
              done={async () => {
                await Promise.all([reload(), reloadProjects()])
              }}
            />
          </SettingRow>
        )}
        <SettingRow title="Copie" summary="Même source et mêmes réglages, sans les données" action="Dupliquer">
          <Duplicate service={service} />
        </SettingRow>
        <Row title="Suppression" summary="Efface aussi les données et les sauvegardes">
          <DeleteButton service={service} />
        </Row>
      </SettingList>
    </div>
  )
}

type MoveProps = { service: ServiceDetail; options: { value: string; label: string }[]; done: () => Promise<void> }

function Move({ service, options, done }: MoveProps) {
  return (
    <Form
      onSubmit={async ({ environmentId }) => {
        await api.post(`/services/${service.id}/move`, { environmentId })
        notify('Service déplacé')
        await done()
      }}
    >
      <p className="text-muted-foreground text-sm">Un service en marche est redéployé.</p>
      <SelectInput key={options[0]!.value} label="Environnement" name="environmentId" options={options} />
      <SubmitButton className="justify-self-end">Déplacer</SubmitButton>
    </Form>
  )
}

function Duplicate({ service }: { service: ServiceDetail }) {
  const [name, setName] = useState(`${service.name}-copie`)
  return (
    <Form
      onSubmit={async () => {
        const { id } = await api.post<{ id: string }>(`/services/${service.id}/duplicate`, { name })
        notify('Service dupliqué')
        navigate('service', id)
      }}
    >
      <SlugInput value={name} onChange={(event) => setName(event.target.value)} />
      <SubmitButton className="justify-self-end">Dupliquer</SubmitButton>
    </Form>
  )
}

function DeleteButton({ service }: { service: ServiceDetail }) {
  const remove = async () => {
    const accepted = await confirm({
      title: `Supprimer ${service.name} ?`,
      description: 'Le service, ses volumes et ses sauvegardes seront effacés. Cette action est définitive.',
      actionLabel: 'Supprimer définitivement',
      destructive: true,
      acknowledge: 'Je comprends que les données seront effacées.',
    })
    if (accepted && (await runAction(() => api.delete(`/services/${service.id}?volumes=supprimer`), 'Service supprimé')))
      navigate('projet', service.projectId, service.environmentId)
  }
  return (
    <Button variant="destructive" size="sm" onClick={remove}>
      Supprimer
    </Button>
  )
}
