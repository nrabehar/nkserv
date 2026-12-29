import type { Me, ServiceDetail } from '@/api/types'
import { PickInput } from '@/components/common/PickInput'
import * as presets from '@/components/common/presets'
import { useResource } from '@/hooks/useResource'

const HEALTH_PATHS = ['/', '/health', '/healthz', '/api/health'].map((value) => ({ value, label: value }))

export function ResourceSettings({ service }: { service: ServiceDetail }) {
  const { data: me } = useResource<Me>('/me')
  return (
    <div className="grid gap-5">
      <PickInput
        label="Processeur (cœurs)"
        name="cpu"
        options={presets.cpuPicks(me?.limits)}
        custom={presets.CUSTOM_CPU}
        defaultValue={String(service.cpu)}
      />
      <PickInput
        label="Mémoire"
        name="memoryMb"
        options={presets.memoryPicks(me?.limits)}
        custom={presets.CUSTOM_MEMORY}
        defaultValue={String(service.memoryMb)}
      />
      {['git', 'image'].includes(service.kind) && !service.volumes.length && (
        <PickInput
          label="Instances"
          name="replicas"
          options={[1, 2, 3, 5].map((count) => ({ value: String(count), label: String(count) }))}
          defaultValue={String(service.replicas)}
        />
      )}
      {service.kind !== 'database' && (
        <>
          <PickInput
            label="Port écouté"
            name="port"
            options={presets.PORT_PICKS}
            custom={presets.CUSTOM_PORT}
            defaultValue={String(service.config.port ?? '')}
          />
          <PickInput
            label="Chemin de contrôle"
            name="healthPath"
            options={HEALTH_PATHS}
            custom={{ placeholder: '/chemin' }}
            defaultValue={service.config.healthPath ?? '/'}
          />
        </>
      )}
    </div>
  )
}
