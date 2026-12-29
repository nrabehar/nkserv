import { api } from '@/api/client'
import type { ServiceDetail } from '@/api/types'
import { Form, SelectInput, SubmitButton } from '@/components/common/Form'
import { Panel } from '@/components/common/Panel'
import { notify } from '@/lib/feedback'

const FREQUENCIES = [
  { value: '0', label: 'Jamais' },
  { value: '6', label: 'Toutes les 6 heures' },
  { value: '24', label: 'Chaque jour' },
  { value: '168', label: 'Chaque semaine' },
]
const KEEP = [3, 7, 14, 30].map((count) => ({ value: String(count), label: `Les ${count} dernières` }))

export function BackupSchedule({ service, reload }: { service: ServiceDetail; reload: () => Promise<void> }) {
  return (
    <Panel title="Sauvegarde automatique" description="Les plus anciennes sont retirées.">
      <Form
        onSubmit={async (values) => {
          await api.put(`/services/${service.id}/backup-schedule`, {
            everyHours: Number(values.everyHours),
            keep: Number(values.keep),
          })
          notify('Programmation enregistrée')
          await reload()
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectInput
            label="Fréquence"
            name="everyHours"
            options={FREQUENCIES}
            defaultValue={String(service.backupEveryHours ?? 0)}
          />
          <SelectInput label="Gardées" name="keep" options={KEEP} defaultValue={String(service.backupKeep)} />
        </div>
        <SubmitButton className="justify-self-end">Enregistrer</SubmitButton>
      </Form>
    </Panel>
  )
}
