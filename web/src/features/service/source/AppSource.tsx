import { useState } from 'react'
import { Combo } from '@/components/common/Combo'
import { PasteButton } from '@/components/common/PasteButton'
import { PickInput } from '@/components/common/PickInput'
import * as presets from '@/components/common/presets'
import { Label } from '@/components/ui/label'
import { IMAGE_PRESETS } from '@/features/new-service/presets'
import { SettingsForm, toChanges } from '../SettingsForm.tsx'
import type { TabProps } from '../ServicePage.tsx'
import { Loading } from '@/components/common/Loading'
import { canPick, GitFields } from './GitFields.tsx'
import { type Origin, useOrigin } from './origins.ts'
import { OriginTabs } from './OriginTabs.tsx'
import { VolumeFields } from './VolumeFields.tsx'

/** Une application vient d'un dépôt ou d'une image. */
export function AppSource({ service, save }: Pick<TabProps, 'service' | 'save'>) {
  const { config } = service
  const repository = useOrigin(service)
  const [fromImage, setFromImage] = useState(service.kind === 'image')
  const choose = (value: string) => {
    setFromImage(value === 'image')
    if (value !== 'image') repository.setOrigin(value as Origin)
  }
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
  if (!repository.connections) return <Loading error={repository.error} onRetry={repository.reload} />
  return (
    <SettingsForm
      title="Source"
      description="Ce qui sera déployé."
      header={<OriginTabs image value={fromImage ? 'image' : repository.origin} onChange={choose} />}
      ready={fromImage || canPick(repository)}
      deployable={!service.deployments.length}
      onSubmit={async (values, deploy) => {
        if (!fromImage && !values.url) throw new Error('Choisissez un dépôt')
        const { volume: path, volumeSizeMb, ...rest } = values
        const preset = IMAGE_PRESETS.find((entry) => entry.image === rest.image)
        return save(
          {
            ...toChanges(rest),
            kind: fromImage ? 'image' : 'git',
            volumes: path ? [{ name: 'data', path, sizeMb: Number(volumeSizeMb) }] : undefined,
            // Une image connue demande sa mémoire habituelle, au moment où on la choisit.
            memoryMb: preset && preset.image !== config.image ? preset.memoryMb : undefined,
          },
          deploy,
        )
      }}
    >
      {!fromImage ? (
        <GitFields service={service} repository={repository} />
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
      {fromImage && !service.volumes.length && <VolumeFields path={volume} onPath={setVolume} />}
    </SettingsForm>
  )
}
