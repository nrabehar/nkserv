import { History } from 'lucide-react'
import type { AuditEntry } from '@/api/types'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDate } from '@/lib/format'
import { ACTION_LABELS } from '@/lib/labels'
import { EmptyState } from './EmptyState.tsx'

export function AuditList({ entries }: { entries: AuditEntry[] }) {
  if (!entries.length) return <EmptyState icon={History} title="Aucune activité" />
  const showsEmail = entries.some((entry) => entry.email !== undefined)
  return (
    <div className="max-h-[32rem] overflow-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Action</TableHead>
            {showsEmail && <TableHead>Utilisateur</TableHead>}
            <TableHead>Adresse IP</TableHead>
            <TableHead className="text-right">Date</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {entries.map((entry) => (
            <TableRow key={entry.id}>
              <TableCell className="font-medium">{ACTION_LABELS[entry.action] ?? entry.action}</TableCell>
              {showsEmail && <TableCell>{entry.email}</TableCell>}
              <TableCell className="text-muted-foreground font-mono text-xs">{entry.ip}</TableCell>
              <TableCell className="text-muted-foreground text-right">{formatDate(entry.at)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
