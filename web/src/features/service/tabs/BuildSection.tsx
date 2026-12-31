import { useState } from 'react'
import { cn } from 'cn'
import { FileCode2, Wand2 } from 'lucide-react'
import { DockerIcon } from '@/components/common/logos'
import { PickInput } from '@/components/common/PickInput'
import { SettingsForm, toChanges } from '../SettingsForm.tsx'
import type { TabProps } from '../ServicePage.tsx'

const MODES = [
  { value: 'auto', label: 'Automatique', detail: 'Reconnaît le langage et prépare tout', icon: Wand2 },
  { value: 'dockerfile', label: 'Dockerfile', detail: 'Suit le fichier du dépôt', icon: DockerIcon },
  { value: 'static', label: 'Site statique', detail: 'Sert les fichiers tels quels', icon: FileCode2 },
]
const DOCKERFILES = ['Dockerfile', 'docker/Dockerfile', 'Dockerfile.prod'].map((value) => ({ value, label: value }))

export function BuildSection({ service: { config }, save }: TabProps) {
  const [mode, setMode] = useState(config.mode ?? 'auto')
  return (
    <SettingsForm deployable onSubmit={(values, deploy) => save(toChanges(values), deploy)}>
      <input type="hidden" name="mode" value={mode} />
      <div role="group" aria-label="Type de construction" className="grid gap-2 @xl:grid-cols-3">
        {MODES.map(({ value, label, detail, icon: Icon }) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === mode}
            onClick={() => setMode(value)}
            className={cn(
              'hover:bg-foreground/5 focus-visible:ring-ring flex items-center gap-3 rounded-lg border p-3 text-left outline-none focus-visible:ring-2',
              value === mode && 'border-foreground/40 bg-foreground/10',
            )}
          >
            <span aria-hidden className="contents">
              <Icon className="size-5 flex-none" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium">{label}</span>
              <span className="text-muted-foreground block text-xs">{detail}</span>
            </span>
          </button>
        ))}
      </div>
      {mode === 'dockerfile' && (
        <PickInput
          label="Dockerfile"
          name="dockerfile"
          options={DOCKERFILES}
          defaultValue={config.dockerfile ?? 'Dockerfile'}
          custom={{ placeholder: 'chemin' }}
        />
      )}
    </SettingsForm>
  )
}
