import { Layers, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import type { Environment } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { Form, SelectInput, SLUG, SlugInput, SubmitButton } from '@/components/common/Form'
import { byText, ListView } from '@/components/common/ListView'
import { Panel } from '@/components/common/Panel'
import { PickInput } from '@/components/common/PickInput'
import { Button } from '@/components/ui/button'
import { href, navigate } from '@/hooks/useRoute'
import { notify, runAction } from '@/lib/feedback'
import { uniqueName } from '@/lib/suggest'
import type { ViewProps } from './ProjectPage.tsx'

const IDEAS = ['preprod', 'essai', 'dev']
const EMPTY = 'vide'

export function EnvironmentsPanel({ project, reload }: ViewProps) {
  const taken = project.environments.map((environment) => environment.name)
  const [name, setName] = useState(() => uniqueName('preprod', taken))
  return (
    <Panel title="Environnements">
      <div className="grid gap-4">
        <ListView
          compact
          items={project.environments}
          itemKey={(environment) => environment.id}
          search={(environment) => environment.name}
          empty={{ icon: Layers, title: 'Aucun environnement' }}
          sorts={[
            { label: 'Production d’abord', compare: () => 0 },
            { label: 'Par nom', compare: byText((environment) => environment.name) },
          ]}
        >
          {(shown) => (
            <ul className="divide-y px-3">
              {shown.map((environment) => (
                <Row key={environment.id} environment={environment} {...{ project, reload }} />
              ))}
            </ul>
          )}
        </ListView>
        <Form
          className="border-t pt-4"
          onSubmit={async ({ from }) => {
            const created = await api.post<{ id: string }>(`/projects/${project.id}/environments`, {
              name,
              from: from === EMPTY ? undefined : from,
            })
            await reload()
            notify('Environnement créé')
            navigate('projet', project.id, created.id)
          }}
        >
          <PickInput
            label="Nouvel environnement"
            value={name}
            onValueChange={setName}
            options={IDEAS.filter((idea) => !taken.includes(idea)).map((idea) => ({ value: idea, label: idea }))}
            custom={SLUG}
            hint="Minuscules, chiffres et tirets."
          />
          <SelectInput
            label="Partir de"
            name="from"
            options={[
              { value: EMPTY, label: 'Un environnement vide' },
              ...project.environments.map((e) => ({ value: e.id, label: `Une copie de ${e.name}, à l’arrêt` })),
            ]}
          />
          <SubmitButton className="justify-self-end">Créer</SubmitButton>
        </Form>
      </div>
    </Panel>
  )
}

type RowProps = Pick<ViewProps, 'project' | 'reload'> & { environment: Environment }

function Row({ project, environment, reload }: RowProps) {
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(environment.name)
  const count = project.services.filter((service) => service.environmentId === environment.id).length
  const remove = async () => {
    const accepted = await confirm({
      title: `Supprimer l’environnement ${environment.name} ?`,
      description: 'Ses variables sont effacées.',
      actionLabel: 'Supprimer',
      destructive: true,
    })
    if (accepted && (await runAction(() => api.delete(`/environments/${environment.id}`), 'Environnement supprimé')))
      await reload()
  }
  return (
    <li className="grid gap-3 py-2 first:pt-0">
      <div className="flex items-center gap-2 text-sm">
        <a href={href('projet', project.id, environment.id)} className="truncate font-medium hover:underline">
          {environment.name}
        </a>
        <span className="text-muted-foreground mr-auto text-xs">
          {count} service{count > 1 ? 's' : ''}
          {environment.isDefault && ', par défaut'}
        </span>
        {!environment.isDefault && (
          <>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Renommer ${environment.name}`}
              aria-expanded={renaming}
              onClick={() => setRenaming(!renaming)}
            >
              <Pencil />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Supprimer ${environment.name}`}
              title={count ? 'Supprimez ou déplacez d’abord ses services' : 'Supprimer'}
              disabled={count > 0}
              onClick={remove}
            >
              <Trash2 />
            </Button>
          </>
        )}
      </div>
      {renaming && (
        <Form
          className="grid-cols-[minmax(0,1fr)_auto] items-end"
          onSubmit={async () => {
            await api.patch(`/environments/${environment.id}`, { name })
            setRenaming(false)
            await reload()
            notify('Environnement renommé')
          }}
        >
          <SlugInput value={name} onChange={(event) => setName(event.target.value)} hint={undefined} />
          <SubmitButton disabled={name === environment.name}>Renommer</SubmitButton>
        </Form>
      )}
    </li>
  )
}
