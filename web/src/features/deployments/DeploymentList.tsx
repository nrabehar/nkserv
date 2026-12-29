import { Rocket } from 'lucide-react'
import type { Deployment } from '@/api/types'
import { byText, choicesOf, ListView } from '@/components/common/ListView'
import { StatusBadge } from '@/components/common/StatusBadge'
import { href } from '@/hooks/useRoute'
import { formatAgo, formatDuration } from '@/lib/format'
import { TRIGGER_LABELS } from '@/lib/labels'

export type DeploymentEntry = Deployment & { serviceId: string; service: string; project: string }

const PENDING = ['queued', 'building', 'deploying']
const trigger = (value: string) => TRIGGER_LABELS[value] ?? value

export function DeploymentList({ entries, compact }: { entries: DeploymentEntry[]; compact?: boolean }) {
  return (
    <ListView
      compact={compact}
      items={entries}
      itemKey={(entry) => entry.id}
      search={(entry) => `${entry.service} ${entry.project} ${entry.ref ?? ''} ${entry.image} ${entry.error ?? ''}`}
      empty={{ icon: Rocket, title: 'Aucun déploiement' }}
      filters={[
        {
          label: 'État',
          options: [
            { value: 'pending', label: 'En cours' },
            { value: 'live', label: 'En ligne' },
            { value: 'failed', label: 'Échecs' },
            { value: 'other', label: 'Remplacés ou annulés' },
          ],
          match: (entry, value) =>
            value === 'pending'
              ? PENDING.includes(entry.status)
              : value === 'other'
                ? ['replaced', 'canceled'].includes(entry.status)
                : entry.status === value,
        },
        {
          label: 'Projet',
          options: choicesOf(entries, (entry) => entry.project),
          match: (entry, value) => entry.project === value,
        },
        {
          label: 'Origine',
          options: choicesOf(entries, (entry) => entry.trigger, trigger),
          match: (entry, value) => entry.trigger === value,
        },
      ]}
      columns={[
        { header: 'État', sort: byText((entry) => entry.status), cell: (entry) => <StatusBadge status={entry.status} /> },
        {
          header: 'Service',
          sort: byText((entry) => entry.service),
          cell: (entry) => (
            <a href={href('service', entry.serviceId, 'deploiements', entry.id)} className="font-medium hover:underline">
              {entry.service} <span className="text-muted-foreground font-normal">{entry.project}</span>
            </a>
          ),
        },
        {
          header: 'Version',
          className: 'w-full max-w-0',
          cell: (entry) => (
            <span className="text-muted-foreground block truncate font-mono text-xs">
              {entry.error ?? entry.ref ?? entry.image}
            </span>
          ),
        },
        {
          header: 'Origine',
          className: 'text-muted-foreground text-xs',
          sort: byText((entry) => entry.trigger),
          cell: (entry) => trigger(entry.trigger),
        },
        {
          header: 'Durée',
          className: 'text-muted-foreground text-xs tabular-nums whitespace-nowrap',
          cell: (entry) => entry.startedAt && entry.finishedAt && formatDuration(entry.startedAt, entry.finishedAt),
        },
        {
          header: 'Lancé',
          className: 'text-muted-foreground text-right text-xs whitespace-nowrap',
          sort: byText((entry) => entry.createdAt),
          cell: (entry) => formatAgo(entry.createdAt),
        },
      ]}
    />
  )
}
