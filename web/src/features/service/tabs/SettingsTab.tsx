import { formatMb, formatNumber } from '@/lib/format'
import { ResourceAdvice } from '../ResourceAdvice.tsx'
import type { TabProps } from '../ServicePage.tsx'
import { SettingList, SettingRow } from '@/components/common/SettingRow'
import { SettingsForm, toChanges } from '../SettingsForm.tsx'
import { ResourceSettings } from './ResourceSettings.tsx'
import { SleepSettings } from './SleepSettings.tsx'

/** Tout ce qui se règle rarement : une ligne par sujet, le détail à la demande. */
export function SettingsTab(props: TabProps) {
  const { service, save, reload } = props
  const { kind } = service
  const sleep = service.sleepAfterMinutes
  return (
    <div className="grid gap-4">
      <ResourceAdvice service={service} reload={reload} />
      <SettingList>
        {kind !== 'compose' && (
          <SettingRow title="Ressources" summary={`${formatNumber(service.cpu, 2)} cœur, ${formatMb(service.memoryMb)}`}>
            <SettingsForm
              title="Ressources"
              description="Des plafonds que le service ne dépasse pas."
              onSubmit={(values) => save(toChanges(values))}
            >
              <ResourceSettings service={service} />
            </SettingsForm>
          </SettingRow>
        )}
        {kind !== 'database' && !!service.domains.length && (
          <SettingRow title="Mise en veille" summary={sleep ? `Après ${sleep} min sans visite` : 'Jamais'}>
            <SleepSettings service={service} reload={reload} />
          </SettingRow>
        )}
      </SettingList>
    </div>
  )
}
