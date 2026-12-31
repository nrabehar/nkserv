import { useState } from 'react'
import { FileButton } from '@/components/common/FileButton'
import { api } from '@/api/client'
import { type FormValues, SelectInput, SwitchInput, TextArea, TextInput } from '@/components/common/Form'
import { COMPOSE_TEMPLATES } from '@/features/new-service/presets'
import { Button } from '@/components/ui/button'
import { href } from '@/hooks/useRoute'
import { notify } from '@/lib/feedback'
import { randomSecret } from '@/lib/suggest'
import { SettingsForm, toChanges } from '../SettingsForm.tsx'
import type { TabProps } from '../ServicePage.tsx'
import { canPick, GitFields } from './GitFields.tsx'
import { type Origin, type RepositoryOrigin, useOrigin } from './origins.ts'
import { OriginTabs } from './OriginTabs.tsx'

type Props = Pick<TabProps, 'service' | 'save' | 'reload'>
const usesRepository = (compose: string) => /^\s+build\s*:/m.test(compose)
const OWN = 'Mon fichier'
const OPTIONS = [...COMPOSE_TEMPLATES.map((template) => template.label), OWN].map((value) => ({ value, label: value }))

/** Le fichier est écrit ici, ou suivi dans un dépôt et relu à chaque déploiement. */
export function ComposeFile({ service, save, reload }: Props) {
  const [followed, setFollowed] = useState(!!service.config.composePath)
  const repository = useOrigin(service)
  const submit = async (values: FormValues, deploy: boolean) => {
    if (followed && !values.url) throw new Error('Choisissez un dépôt')
    // Un déploiement relit le dépôt de toute façon.
    if (deploy) return save({ ...toChanges(values), ...(followed ? {} : { composePath: '' }) }, true)
    await save({ ...toChanges(values), ...(followed ? {} : { composePath: '' }) })
    // Lu tout de suite : une erreur se voit ici, et les conteneurs sont connus pour les domaines.
    if (followed) {
      await api.post(`/services/${service.id}/compose/read`, {})
      notify('Fichier lu dans le dépôt')
      await reload()
    }
  }
  return (
    <SettingsForm
      title="Fichier Compose"
      description="Chaque conteneur garde les limites indiquées dans le fichier."
      onSubmit={submit}
      deployable={!service.deployments.length}
      ready={!followed || canPick(repository)}
      header={
        <>
          <SwitchInput
            label="Suivre un dépôt Git"
            hint="Le fichier, et ceux qu’il monte, sont relus à chaque déploiement."
            checked={followed}
            onCheckedChange={setFollowed}
          />
          {followed && <OriginTabs value={repository.origin} onChange={(value) => repository.setOrigin(value as Origin)} />}
        </>
      }
    >
      {followed ? (
        <FollowedFile service={service} repository={repository} />
      ) : (
        <WrittenFile service={service} repository={repository} />
      )}
    </SettingsForm>
  )
}

function FollowedFile({ service, repository }: Pick<Props, 'service'> & { repository: RepositoryOrigin }) {
  if (!canPick(repository)) return <GitFields service={service} repository={repository} compose />
  return (
    <>
      <GitFields service={service} repository={repository} compose />
      <TextInput
        label="Fichier dans le dépôt"
        name="composePath"
        className="[&_input]:font-mono"
        defaultValue={service.config.composePath || 'compose.yml'}
        required
      />
      {service.config.composePath && service.compose && (
        <details className="text-sm">
          <summary className="text-muted-foreground cursor-pointer">Dernière version lue</summary>
          <pre className="bg-muted mt-2 max-h-96 overflow-auto rounded-lg p-3 font-mono text-xs">{service.compose}</pre>
        </details>
      )}
    </>
  )
}

function WrittenFile({ service, repository }: Pick<Props, 'service'> & { repository: RepositoryOrigin }) {
  const [text, setText] = useState(service.compose ?? '')
  const [chosen, setChosen] = useState(OWN)
  // Un seul mot de passe par pile : ses services doivent s'accorder.
  const choose = (label: string) => {
    setChosen(label)
    const template = COMPOSE_TEMPLATES.find((entry) => entry.label === label)
    if (template) setText(template.text.replaceAll('__SECRET__', randomSecret()))
  }
  const write = (next: string) => {
    setChosen(OWN)
    setText(next)
  }
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <SelectInput label="Partir d'un modèle" className="w-64" options={OPTIONS} value={chosen} onValueChange={choose} />
        <FileButton accept=".yml,.yaml,text/yaml" onText={write}>
          Importer un fichier
        </FileButton>
      </div>
      <TextArea
        label="Contenu"
        name="compose"
        value={text}
        onChange={(event) => write(event.target.value)}
        className="min-h-72"
        hint="Les « ${NOM} » prennent leur valeur dans l’onglet Variables. Les options qui donnent accès au serveur sont refusées."
        required
      />
      {usesRepository(text) && (
        <>
          <OriginTabs value={repository.origin} onChange={(value) => repository.setOrigin(value as Origin)} />
          {canPick(repository) ? (
            <GitFields service={service} repository={repository} compose />
          ) : (
            <Button className="justify-self-start" nativeButton={false} render={<a href={href('integrations', 'depots')} />}>
              Connecter un compte
            </Button>
          )}
        </>
      )}
    </>
  )
}
