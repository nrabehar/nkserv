import { useState } from 'react'
import { Combo } from '@/components/common/Combo'
import { PasteButton } from '@/components/common/PasteButton'
import { PickInput } from '@/components/common/PickInput'
import * as presets from '@/components/common/presets'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { IMAGE_PRESETS } from '@/features/new-service/presets'
import { SettingsForm, toChanges } from '../SettingsForm.tsx'
import type { TabProps } from '../ServicePage.tsx'
import { GitFields } from './GitFields.tsx'
import { VolumeFields } from './VolumeFields.tsx'

const PROVIDERS = [
  { value: 'git', label: 'Dépôt Git' },
  { value: 'image', label: 'Image Docker' },
]

/** Une application vient d'un dépôt ou d'une image. */
export function AppSource({ service, save }: Pick<TabProps, 'service' | 'save'>) {
  const { config } = service
  const [provider, setProvider] = useState<string>(service.kind)
  const [image, setImage] = useState(config.image ?? '')
  const [port, setPort] = useState(String(config.port ?? (service.kind === 'git' ? 3000 : 80)))
  const [volume, setVolume] = useState('')

  const chooseImage = (next: string) => {
    setImage(next)
    const preset = IMAGE_PRESETS.find((entry) => entry.image === next)
    if (!preset) return
    setPort(String(preset.port))
    setVolume(preset.volume)
  }
  return (
    <SettingsForm
      title="Source"
      description="Ce qui sera déployé."
      onSubmit={(values) => {
        const { volume: path, volumeSizeMb, ...rest } = values
        const preset = IMAGE_PRESETS.find((entry) => entry.image === rest.image)
        return save({
          ...toChanges(rest),
          kind: provider,
          volumes: path ? [{ name: 'data', path, sizeMb: Number(volumeSizeMb) }] : undefined,
          // Une image connue demande sa mémoire habituelle, au moment où on la choisit.
          memoryMb: preset && preset.image !== config.image ? preset.memoryMb : undefined,
        })
      }}
    >
      <RadioGroup value={provider} onValueChange={(value) => setProvider(String(value))} className="flex gap-6">
        {PROVIDERS.map((entry) => (
          <Label key={entry.value} className="flex items-center gap-2">
            <RadioGroupItem value={entry.value} /> {entry.label}
          </Label>
        ))}
      </RadioGroup>
      {provider === 'git' ? (
        <GitFields service={service} />
      ) : (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            <div className="grid gap-2">
              <Label htmlFor="image">Image</Label>
              <Combo
                id="image"
                name="image"
                value={image}
                onChange={chooseImage}
                options={IMAGE_PRESETS.map((entry) => ({ value: entry.image, label: entry.label }))}
                free={{ required: true, placeholder: 'registre/image:version', className: 'font-mono' }}
              />
            </div>
            <PasteButton onPaste={chooseImage} />
          </div>
          <PickInput
            label="Port écouté"
            name="port"
            options={presets.PORT_PICKS}
            custom={presets.CUSTOM_PORT}
            value={port}
            onValueChange={setPort}
          />
        </>
      )}
      {!service.volumes.length && <VolumeFields path={volume} onPath={setVolume} />}
    </SettingsForm>
  )
}
