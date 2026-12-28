import { UserPlus } from 'lucide-react'
import { useState } from 'react'
import type { AdminUser, Plan } from '@/api/types'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatMb, formatMoney } from '@/lib/format'
import { NewUserDialog } from '../NewUserDialog.tsx'
import { UserSheet } from '../UserSheet.tsx'

type Props = { users: AdminUser[]; plans: Plan[]; reload: () => Promise<void> }

export function UsersTab({ users, plans, reload }: Props) {
  const [selectedId, setSelectedId] = useState<string>()
  const [creating, setCreating] = useState(false)
  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button onClick={() => setCreating(true)}>
          <UserPlus /> Nouvel utilisateur
        </Button>
      </div>
      <Card>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Utilisateur</TableHead>
                <TableHead>Offre</TableHead>
                <TableHead>État</TableHead>
                <TableHead className="text-right">Mémoire</TableHead>
                <TableHead className="text-right">Disque</TableHead>
                <TableHead className="text-right">Solde</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((user) => (
                <TableRow key={user.id}>
                  <TableCell>
                    <span className="font-medium">{user.email}</span>
                    {user.role === 'admin' && <span className="text-muted-foreground block text-xs">Administrateur</span>}
                  </TableCell>
                  <TableCell>
                    {user.plan}
                    {Object.keys(user.overrides).length > 0 && (
                      <span className="text-muted-foreground block text-xs">Limites ajustées</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={user.status} />
                    {user.suspendReason && <span className="text-muted-foreground block text-xs">{user.suspendReason}</span>}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs">
                    {formatMb(user.usage.memory_mb)} sur {formatMb(user.limits.memoryMb)}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs">
                    {formatMb(user.usage.disk_mb)} sur {formatMb(user.limits.diskMb)}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs">{formatMoney(user.balance)}</TableCell>
                  <TableCell className="text-right">
                    <Button variant="outline" size="sm" aria-label={`Gérer ${user.email}`} onClick={() => setSelectedId(user.id)}>
                      Gérer
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <UserSheet
        user={users.find((user) => user.id === selectedId)}
        plans={plans}
        reload={reload}
        onClose={() => setSelectedId(undefined)}
      />
      <NewUserDialog open={creating} onOpenChange={setCreating} plans={plans} reload={reload} />
    </div>
  )
}
