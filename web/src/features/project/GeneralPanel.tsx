import { useState } from 'react'
import { api } from '@/api/client'
import { Form, SlugInput, SubmitButton } from '@/components/common/Form'
import { Panel } from '@/components/common/Panel'
import { TagsInput } from '@/components/common/TagsInput'
import { navigate } from '@/hooks/useRoute'
import { notify } from '@/lib/feedback'
import { useResource } from '@/hooks/useResource'
import type { Project } from '@/api/types'
import type { ViewProps } from './ProjectPage.tsx'

const SUGGESTED = ['client', 'interne', 'essai']

/** Nom, étiquettes et copie complète du projet. */
export function GeneralPanel({ project, reload }: ViewProps) {
  const { data: projects } = useResource<Project[]>('/projects')
  const [name, setName] = useState(project.name)
  const [chosen, setChosen] = useState(project.tags)
  const options = [...new Set([...SUGGESTED, ...(projects ?? []).flatMap((entry) => entry.tags), ...chosen])]
  return (
    <Panel title="Projet">
      <div className="grid gap-6">
        <Form
          onSubmit={async () => {
            if (name !== project.name) await api.patch(`/projects/${project.id}`, { name })
            await api.put(`/projects/${project.id}/tags`, { tags: chosen })
            notify('Projet enregistré')
            await reload()
          }}
        >
          <SlugInput value={name} onChange={(event) => setName(event.target.value)} />
          <TagsInput label="Étiquettes" options={options} value={chosen} onChange={setChosen} />
          <SubmitButton className="justify-self-end">Enregistrer</SubmitButton>
        </Form>
      </div>
    </Panel>
  )
}

export function DuplicatePanel({ project, reload }: ViewProps) {
  const [copy, setCopy] = useState(`${project.name}-copie`)
  return (
    <Form
      onSubmit={async () => {
        const { id } = await api.post<{ id: string }>(`/projects/${project.id}/duplicate`, { name: copy })
        await reload()
        notify('Projet dupliqué, à l’arrêt')
        navigate('projet', id)
      }}
    >
      <SlugInput label="Nom de la copie" value={copy} onChange={(event) => setCopy(event.target.value)} />
      <SubmitButton className="justify-self-end">Dupliquer</SubmitButton>
    </Form>
  )
}
