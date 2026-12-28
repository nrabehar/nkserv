import type { ServiceKind } from '@/api/types'
import { SelectInput, TextArea, TextInput } from '@/components/common/Form'
import { BUILD_MODES } from '@/features/service/build-modes'

const COMPOSE_SAMPLE = `services:
  web:
    image: nginx:1.29-alpine
    ports: ["80"]
    mem_limit: 128m
`
const ENGINES = [
  { value: 'postgres', label: 'PostgreSQL 18' },
  { value: 'mysql', label: 'MySQL 8.4' },
  { value: 'redis', label: 'Redis 8' },
]

export function SourceFields({ kind }: { kind: ServiceKind }) {
  if (kind === 'git')
    return (
      <div className="grid gap-4 sm:grid-cols-2">
        <TextInput
          className="sm:col-span-2"
          label="Adresse du dépôt"
          name="url"
          type="url"
          placeholder="https://github.com/equipe/projet"
          required
        />
        <TextInput label="Branche" name="branch" defaultValue="main" required />
        <SelectInput label="Construction" name="mode" options={BUILD_MODES} />
        <TextInput
          className="sm:col-span-2"
          label="Jeton d'accès"
          name="gitToken"
          type="password"
          autoComplete="off"
          hint="Seulement pour un dépôt privé."
        />
      </div>
    )
  if (kind === 'image')
    return <TextInput label="Image" name="image" placeholder="nginx:1.29-alpine" className="font-mono" required />
  if (kind === 'database') return <SelectInput label="Moteur" name="engine" options={ENGINES} />
  return (
    <TextArea
      label="Fichier Compose"
      name="compose"
      defaultValue={COMPOSE_SAMPLE}
      hint="Chaque service doit indiquer une image. Les options qui donnent accès au serveur sont refusées."
    />
  )
}
