import { cn } from 'cn'
import { FolderPlus } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { api } from '@/api/client'
import type { Me, Project, ServiceKind } from '@/api/types'
import { EmptyState } from '@/components/common/EmptyState'
import { Form, type FormValues, SelectInput, SlugInput, SubmitButton, TextArea, TextInput } from '@/components/common/Form'
import { Loading } from '@/components/common/Loading'
import { PageHeader } from '@/components/common/PageHeader'
import { Panel } from '@/components/common/Panel'
import { Button } from '@/components/ui/button'
import { KIND_ICONS } from '@/features/overview/ServiceCard'
import { useResource } from '@/hooks/useResource'
import { href, navigate } from '@/hooks/useRoute'
import { KIND_LABELS } from '@/lib/labels'
import { QuotaImpact } from './QuotaImpact.tsx'
import { SourceFields } from './SourceFields.tsx'
import { toRequest } from './to-request.ts'

const KINDS: { kind: ServiceKind; description: string }[] = [
  { kind: 'git', description: 'Construit et déploie à chaque push.' },
  { kind: 'image', description: "Lance une image d'un registre." },
  { kind: 'compose', description: "Plusieurs conteneurs d'un même fichier." },
  { kind: 'database', description: 'PostgreSQL, MySQL ou Redis.' },
]

export function NewServicePage({ me, projectId }: { me: Me; projectId?: string }) {
  const { data: projects, error, reload } = useResource<Project[]>('/projects')
  const [kind, setKind] = useState<ServiceKind>('git')
  const [size, setSize] = useState({ cpu: 0.25, memoryMb: 256, volumeMb: 0 })
  if (!projects) return <Loading error={error} onRetry={reload} />
  if (!projects.length)
    return (
      <EmptyState
        icon={FolderPlus}
        title="Aucun projet"
        description="Un service appartient à un projet. Créez d'abord le projet."
      >
        <Button render={<a href={href()} />} nativeButton={false}>
          Aller aux projets
        </Button>
      </EmptyState>
    )

  const isApp = kind === 'git' || kind === 'image'
  const usesVolume = kind !== 'git' && kind !== 'image'
  // Les champs du formulaire restent la source de vérité ; l'aperçu les relit à chaque saisie.
  const readSize = (event: FormEvent<HTMLFormElement>) => {
    const data = new FormData(event.currentTarget)
    const volumes = data.get('volume') || kind === 'database' ? Number(data.get('volumeSizeMb') ?? 0) : 0
    setSize({ cpu: Number(data.get('cpu') ?? 0.25), memoryMb: Number(data.get('memoryMb') ?? 128), volumeMb: volumes })
  }
  const create = async (values: FormValues) => {
    const { projectId: target, ...fields } = values
    const { id } = await api.post<{ id: string }>(`/projects/${target}/services`, toRequest(kind, fields))
    navigate('service', id)
  }
  const choose = (next: ServiceKind) => {
    setKind(next)
    setSize({ cpu: 0.25, memoryMb: next === 'compose' ? 128 : 256, volumeMb: next === 'database' ? 1024 : 0 })
  }

  return (
    <>
      <PageHeader
        title="Nouveau service"
        description="Choisissez la source, puis les ressources. Le déploiement démarre à la création."
      />
      <div role="radiogroup" aria-label="Type de service" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {KINDS.map((option) => {
          const Icon = KIND_ICONS[option.kind]
          return (
            <button
              key={option.kind}
              type="button"
              role="radio"
              aria-checked={kind === option.kind}
              onClick={() => choose(option.kind)}
              className={cn(
                'bg-card grid gap-2 rounded-xl border p-4 text-left transition-colors',
                kind === option.kind ? 'border-foreground ring-foreground ring-1' : 'hover:border-foreground/30',
              )}
            >
              <Icon className="size-5" />
              <span className="text-sm font-medium">{KIND_LABELS[option.kind]}</span>
              <span className="text-muted-foreground text-xs">{option.description}</span>
            </button>
          )
        })}
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Form key={kind} onSubmit={create} onInput={readSize} className="gap-6">
          <Panel title="Source">
            <div className="grid gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectInput
                  label="Projet"
                  name="projectId"
                  options={projects.map((p) => ({ value: p.id, label: p.name }))}
                  defaultValue={projectId}
                />
                <SlugInput />
              </div>
              <SourceFields kind={kind} />
            </div>
          </Panel>
          {kind !== 'compose' && (
            <Panel title="Ressources" description="Des plafonds. Le service ne peut pas les dépasser.">
              <div className="grid gap-4 sm:grid-cols-3">
                <TextInput
                  label="Processeur"
                  name="cpu"
                  type="number"
                  step="0.05"
                  min="0.05"
                  defaultValue="0.25"
                  suffix="cœurs"
                />
                <TextInput label="Mémoire" name="memoryMb" type="number" min="32" defaultValue="256" suffix="Mo" />
                {isApp && <TextInput label="Port écouté" name="port" type="number" min="1" max="65535" placeholder="3000" />}
              </div>
            </Panel>
          )}
          {usesVolume && (
            <Panel title="Stockage">
              <TextInput
                label="Taille des volumes"
                name="volumeSizeMb"
                type="number"
                min="16"
                defaultValue="1024"
                suffix="Mo"
                hint="Les données des volumes survivent aux redéploiements."
              />
            </Panel>
          )}
          {isApp && (
            <Panel title="Options" description="Modifiables après la création.">
              <div className="grid gap-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextInput
                    label="Dossier à conserver"
                    name="volume"
                    placeholder="/data"
                    hint="Vide : les fichiers écrits sont perdus à chaque déploiement."
                  />
                  <TextInput
                    label="Taille du volume"
                    name="volumeSizeMb"
                    type="number"
                    min="16"
                    defaultValue="1024"
                    suffix="Mo"
                  />
                </div>
                <TextArea
                  label="Variables d'environnement"
                  name="env"
                  placeholder={'NOM=valeur\nAUTRE=valeur'}
                  className="min-h-24 font-mono text-xs"
                />
              </div>
            </Panel>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" render={<a href={href()} />} nativeButton={false}>
              Annuler
            </Button>
            <SubmitButton>Créer et déployer</SubmitButton>
          </div>
        </Form>
        <QuotaImpact me={me} projects={projects} {...size} />
      </div>
    </>
  )
}
