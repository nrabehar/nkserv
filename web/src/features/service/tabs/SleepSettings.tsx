import { api } from '@/api/client'
import type { ServiceDetail } from '@/api/types'
import { Panel } from '@/components/common/Panel'
import { PickInput } from '@/components/common/PickInput'
import { notify, runAction } from '@/lib/feedback'

const DELAYS = [
  { value: '0', label: 'Jamais' },
  { value: '15', label: '15 min' },
  { value: '30', label: '30 min' },
  { value: '60', label: '1 h' },
  { value: '240', label: '4 h' },
  { value: '1440', label: '1 jour' },
]

export function SleepSettings({ service, reload }: { service: ServiceDetail; reload: () => Promise<unknown> }) {
  const change = (value: string) =>
    runAction(async () => {
      await api.put(`/services/${service.id}/sleep`, { minutes: Number(value) || null })
      notify('Mise en veille enregistrée')
      await reload()
    })
  return (
    <Panel
      title="Mise en veille"
      description="Sans visite, le service s'arrête et ne consomme plus. La visite suivante le relance en quelques secondes."
    >
      <PickInput
        label="Arrêter après"
        options={DELAYS}
        value={String(service.sleepAfterMinutes ?? 0)}
        onValueChange={(value) => void change(value)}
      />
    </Panel>
  )
}
