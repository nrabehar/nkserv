import { History } from 'lucide-react'
import type { AuditEntry } from '@/api/types'
import { formatDate } from '@/lib/format'
import { ACTION_LABELS } from '@/lib/labels'
import { byText, choicesOf, type Column, ListView } from './ListView.tsx'

const action = (entry: AuditEntry) => ACTION_LABELS[entry.action] ?? entry.action

/** Un administrateur qui gère un compte : son nom, et le compte concerné. */
const author = (entry: AuditEntry) => (entry.account ? `${entry.email}, pour ${entry.account}` : entry.email)

export function AuditList({ entries, compact }: { entries: AuditEntry[]; compact?: boolean }) {
  const showsEmail = entries.some((entry) => entry.email !== undefined)
  const email: Column<AuditEntry> = { header: 'Utilisateur', sort: byText((e) => e.email ?? ''), cell: author }
  return (
    <ListView
      compact={compact}
      items={entries}
      itemKey={(entry) => String(entry.id)}
      search={(entry) => `${action(entry)} ${author(entry) ?? ''} ${entry.ip ?? ''}`}
      empty={{ icon: History, title: 'Aucune activité' }}
      filters={[
        {
          label: 'Action',
          options: choicesOf(
            entries,
            (entry) => entry.action,
            (value) => ACTION_LABELS[value] ?? value,
          ),
          match: (entry, value) => entry.action === value,
        },
        ...(showsEmail
          ? [
              {
                label: 'Utilisateur',
                options: choicesOf(entries, (entry) => entry.email ?? ''),
                match: (entry: AuditEntry, value: string) => entry.email === value,
              },
            ]
          : []),
      ]}
      columns={[
        { header: 'Action', sort: byText(action), className: 'font-medium', cell: action },
        ...(showsEmail ? [email] : []),
        { header: 'Adresse IP', className: 'text-muted-foreground font-mono text-xs', cell: (entry) => entry.ip },
        {
          header: 'Date',
          className: 'text-muted-foreground text-right',
          sort: byText((entry) => entry.at),
          cell: (entry) => formatDate(entry.at),
        },
      ]}
    />
  )
}
