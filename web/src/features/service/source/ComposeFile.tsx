import { useState } from 'react'
import { FileButton } from '@/components/common/FileButton'
import { SelectInput, TextArea } from '@/components/common/Form'
import { COMPOSE_TEMPLATES } from '@/features/new-service/presets'
import { randomSecret } from '@/lib/suggest'
import { SettingsForm, toChanges } from '../SettingsForm.tsx'
import type { TabProps } from '../ServicePage.tsx'
import { GitFields } from './GitFields.tsx'

const usesRepository = (compose: string) => /^\s+build\s*:/m.test(compose)
const OWN = 'Mon fichier'
const OPTIONS = [...COMPOSE_TEMPLATES.map((template) => template.label), OWN].map((value) => ({ value, label: value }))

export function ComposeFile({ service, save }: Pick<TabProps, 'service' | 'save'>) {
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
    <SettingsForm
      title="Fichier Compose"
      description="Chaque conteneur garde les limites indiquées ici."
      onSubmit={(values) => save(toChanges(values))}
    >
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
        hint="Chaque service indique une image, ou « build: » pour la construire depuis un dépôt. Les options qui donnent accès au serveur sont refusées."
        required
      />
      {usesRepository(text) && <GitFields service={service} compose />}
    </SettingsForm>
  )
}
