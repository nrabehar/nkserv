import { CalendarClock, Play } from 'lucide-react'
import { api } from '@/api/client'
import { byText, choicesOf, ListView } from '@/components/common/ListView'
import { Loading } from '@/components/common/Loading'
import { PageHeader } from '@/components/common/PageHeader'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { href } from '@/hooks/useRoute'
import { runAction } from '@/lib/feedback'
import { formatAgo } from '@/lib/format'

type About = { serviceId: string; service: string; project: string; access: string }
type Schedules = {
  tasks: (About & {
    id: string
    name: string
    schedule: string
    command: string
    lastRun: string | null
    lastCode: number | null
  })[]
  backups: (About & { every: number; keep: number })[]
}

type Planned = About & {
  key: string
  kind: 'task' | 'backup'
  name: string
  detail: string
  task?: Schedules['tasks'][number]
}

export function SchedulesPage() {
  const { data, error, reload } = useResource<Schedules>('/schedules', 10_000)
  if (!data) return <Loading error={error} onRetry={reload} />
  const run = async (id: string) => {
    if (await runAction(() => api.post(`/tasks/${id}/run`), 'Tâche exécutée')) await reload()
  }
  const planned: Planned[] = [
    ...data.tasks.map((task) => ({
      ...task,
      key: task.id,
      kind: 'task' as const,
      detail: `${task.schedule} ${task.command}`,
      task,
    })),
    ...data.backups.map((backup) => ({
      ...backup,
      key: `backup-${backup.serviceId}`,
      kind: 'backup' as const,
      name: 'Sauvegarde',
      detail: `Toutes les ${backup.every} h, ${backup.keep} conservées`,
    })),
  ]
  return (
    <>
      <PageHeader title="Planifications" description="Heures en temps universel." />
      <ListView
        items={planned}
        itemKey={(entry) => entry.key}
        search={(entry) => `${entry.name} ${entry.service} ${entry.project} ${entry.detail}`}
        empty={{
          icon: CalendarClock,
          title: 'Rien de planifié',
          description:
            "Ajoutez une tâche dans « Tâches planifiées » d'un service, ou une sauvegarde dans « Volumes et sauvegardes ».",
        }}
        filters={[
          {
            label: 'Type',
            options: [
              { value: 'task', label: 'Tâches' },
              { value: 'backup', label: 'Sauvegardes' },
            ],
            match: (entry, value) => entry.kind === value,
          },
          {
            label: 'Projet',
            options: choicesOf(planned, (entry) => entry.project),
            match: (entry, value) => entry.project === value,
          },
        ]}
        columns={[
          { header: 'Nom', className: 'font-medium', sort: byText((entry) => entry.name), cell: (entry) => entry.name },
          {
            header: 'Service',
            sort: byText((entry) => entry.service),
            cell: (entry) => (
              <a
                href={href('service', entry.serviceId, entry.kind === 'task' ? 'taches' : 'donnees')}
                className="hover:underline"
              >
                {entry.service} <span className="text-muted-foreground">{entry.project}</span>
              </a>
            ),
          },
          {
            header: 'Fréquence et commande',
            className: 'w-full max-w-0',
            cell: (entry) => <span className="text-muted-foreground block truncate font-mono text-xs">{entry.detail}</span>,
          },
          {
            header: 'Dernier passage',
            className: 'text-muted-foreground text-xs whitespace-nowrap',
            cell: (entry) =>
              entry.task && (
                <span className="flex items-center gap-2">
                  {entry.task.lastCode !== null && <StatusBadge status={entry.task.lastCode === 0 ? 'done' : 'failed'} />}
                  {entry.task.lastRun ? formatAgo(entry.task.lastRun) : 'Jamais'}
                </span>
              ),
          },
          {
            header: 'Actions',
            className: 'text-right',
            cell: (entry) =>
              entry.task &&
              entry.access !== 'viewer' && (
                <Button variant="outline" size="sm" onClick={() => run(entry.task!.id)}>
                  <Play /> Lancer
                </Button>
              ),
          },
        ]}
      />
    </>
  )
}
