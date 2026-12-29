import type { Me } from '@/api/types'
import { PickInput } from '@/components/common/PickInput'
import * as presets from '@/components/common/presets'
import { VOLUME_PICKS } from '@/features/new-service/presets'
import { useResource } from '@/hooks/useResource'

/** Les fichiers à garder entre deux déploiements. Proposé tant que le service n'a pas de volume. */
export function VolumeFields({ path, onPath }: { path: string; onPath: (path: string) => void }) {
  const { data: me } = useResource<Me>('/me')
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <PickInput
        label="Dossier à conserver"
        name="volume"
        options={VOLUME_PICKS}
        custom={{ placeholder: 'Aucun' }}
        value={path}
        onValueChange={onPath}
      />
      {path && (
        <PickInput
          label="Taille du volume"
          name="volumeSizeMb"
          options={presets.volumePicks(me?.limits)}
          custom={presets.CUSTOM_VOLUME}
          defaultValue="1024"
        />
      )}
    </div>
  )
}
