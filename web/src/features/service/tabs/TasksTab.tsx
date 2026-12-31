import { CalendarClock, Play, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import { confirm } from '@/components/common/confirm'
import { DialogButton } from '@/components/common/DialogButton'
import { byText, ListView } from '@/components/common/ListView'
import { Form, SubmitButton, TextInput } from '@/components/common/Form'
import { PickInput } from '@/components/common/PickInput'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { useResource } from '@/hooks/useResource'
import { notify, runAction } from '@/lib/feedback'
import { formatDate } from '@/lib/format'
import type { TabProps } from '../ServicePage.tsx'
import { Row, SettingList, SettingRow } from '@/components/common/SettingRow'

type Task = {
  id: string
  name: string
  schedule: string
  command: string
  lastRun: string | null
  lastCode: number | null
  lastOutput: string | null
}
type Tasks = { releaseCommand: string | null; tasks: Task[] }

const SCHEDULES = [
  { value: '*/5 * * * *', label: 'Toutes les 5 minutes' },
  { value: '0 * * * *', label: 'Chaque heure' },
  { value: '0 2 * * *', label: 'Chaque nuit à 2 h' },
  { value: '0 2 * * 1', label: 'Chaque lundi à 2 h' },
  { value: '0 2 1 * *', label: 'Le 1er du mois à 2 h' },
]
const scheduleLabel = (schedule: string) => SCHEDULES.find((option) => option.value === schedule)?.label ?? schedule

export function TasksTab({ service, reload: reloadService }: TabProps) {
  const { data, reload } = useResource<Tasks>(`/services/${service.id}/tasks`, 10_000)
  const [busy, setBusy] = useState<string>()
  if (!data) return null
  const canWrite = service.access !== 'viewer'
  const run = async (task: Task) => {
    setBusy(task.id)
    await runAction(() => api.post(`/tasks/${task.id}/run`, {}))
    setBusy(undefined)
    await reload()
  }
  const remove = async (task: Task) => {
    const accepted = await confirm({
      title: 'Retirer cette tâche ?',
      description: `« ${task.name} » ne sera plus exécutée.`,
      actionLabel: 'Retirer',
      destructive: true,
    })
    if (accepted && (await runAction(() => api.delete(`/tasks/${task.id}`)))) await reload()
  }
  const release = canWrite && ['git', 'image'].includes(service.kind)
  const previews = service.access === 'owner' && service.kind === 'git' && !service.previewOf
  return (
    <div className="flex flex-1 flex-col gap-4">
      {(release || previews) && (
        <SettingList>
          {release && (
            <SettingRow title="Avant chaque déploiement" summary={data.releaseCommand || 'Aucune commande'}>
              <p className="text-muted-foreground text-sm">
                Lancée avec la nouvelle image et vos variables, par exemple pour les migrations. Un échec garde l’ancienne
                version.
              </p>
              <Form
                onSubmit={async (values) => {
                  await api.put(`/services/${service.id}/release-command`, { command: values.command })
                  notify('Commande enregistrée')
                  await reload()
                }}
              >
                <TextInput
                  label="Commande"
                  name="command"
                  className="[&_input]:font-mono"
                  defaultValue={data.releaseCommand ?? ''}
                  placeholder="npm run migrate"
                />
                <SubmitButton className="justify-self-end">Enregistrer</SubmitButton>
              </Form>
            </SettingRow>
          )}
          {previews && (
            <Row title="Aperçu par demande de fusion" summary="Le webhook du dépôt doit aussi les envoyer.">
              <Switch
                aria-label="Créer un aperçu par demande de fusion"
                checked={service.previewsEnabled}
                onCheckedChange={(enabled) =>
                  void runAction(async () => {
                    await api.put(`/services/${service.id}/previews`, { enabled })
                    await reloadService()
                  }, 'Réglage enregistré')
                }
              />
            </Row>
          )}
        </SettingList>
      )}
      <ListView
        compact
        items={data.tasks}
        itemKey={(task) => task.id}
        search={(task) => `${task.name} ${task.command} ${scheduleLabel(task.schedule)}`}
        empty={{ icon: CalendarClock, title: 'Aucune tâche', description: "Une tâche s'exécute dans le conteneur en marche." }}
        actions={
          canWrite && (
            <DialogButton
              variant="default"
              size="default"
              label={
                <>
                  <Plus /> Ajouter une tâche
                </>
              }
              title="Ajouter une tâche"
            >
              {(close) => (
                <Form
                  onSubmit={async (values) => {
                    await api.post(`/services/${service.id}/tasks`, values)
                    notify('Tâche ajoutée')
                    close()
                    await reload()
                  }}
                >
                  <TextInput label="Nom" name="name" required maxLength={60} />
                  <TextInput label="Commande" name="command" required className="[&_input]:font-mono" />
                  <PickInput
                    label="Fréquence, en temps universel"
                    name="schedule"
                    options={SCHEDULES}
                    custom={{ placeholder: '30 6 * * 1-5', required: true }}
                  />
                  <SubmitButton className="justify-self-end">Ajouter</SubmitButton>
                </Form>
              )}
            </DialogButton>
          )
        }
        filters={[
          {
            label: 'Dernier passage',
            options: [
              { value: 'ok', label: 'Réussi' },
              { value: 'failed', label: 'En échec' },
              { value: 'never', label: 'Jamais lancée' },
            ],
            match: (task, value) =>
              value === 'never' ? !task.lastRun : !!task.lastRun && (task.lastCode === 0) === (value === 'ok'),
          },
        ]}
        sorts={[
          { label: 'Par nom', compare: byText((task) => task.name) },
          { label: 'Dernier passage', compare: (a, b) => (b.lastRun ?? '').localeCompare(a.lastRun ?? '') },
        ]}
      >
        {(shown) => (
          <ul className="divide-y">
            {shown.map((task) => (
              <li key={task.id} className="grid gap-2 p-4 text-sm">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-medium">{task.name}</span>
                  <span className="text-muted-foreground text-xs">{scheduleLabel(task.schedule)}</span>
                  {canWrite && (
                    <div className="ml-auto flex gap-1">
                      <Button variant="outline" size="sm" disabled={busy === task.id} onClick={() => run(task)}>
                        <Play /> Lancer
                      </Button>
                      <Button variant="ghost" size="icon-sm" aria-label={`Retirer ${task.name}`} onClick={() => remove(task)}>
                        <Trash2 />
                      </Button>
                    </div>
                  )}
                </div>
                <code className="text-muted-foreground font-mono text-xs break-all">{task.command}</code>
                {task.lastRun && task.lastCode !== null && (
                  <details>
                    <summary className={task.lastCode ? 'text-destructive cursor-pointer text-xs' : 'cursor-pointer text-xs'}>
                      {task.lastCode ? 'Échec' : 'Réussie'} le {formatDate(task.lastRun)}
                    </summary>
                    <pre className="bg-muted mt-2 max-h-48 overflow-auto rounded-lg p-3 font-mono text-xs whitespace-pre-wrap">
                      {task.lastOutput || 'Aucune sortie'}
                    </pre>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </ListView>
    </div>
  )
}
