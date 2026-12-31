import { RotateCcw, UserPlus, Users } from 'lucide-react'
import { useState } from 'react'
import type { AdminUser, Plan } from '@/api/types'
import { byNumber, byText, choicesOf, ListView } from '@/components/common/ListView'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { formatDay, formatMb } from '@/lib/format'
import { NewUserDialog } from '../NewUserDialog.tsx'
import { resetLimits } from '../resetLimits.ts'
import { UserSheet } from '../UserSheet.tsx'

type Props = { users: AdminUser[]; plans: Plan[]; reload: () => Promise<void> }

const RIGHT = 'text-right font-mono text-xs'

export function UsersTab({ users, plans, reload }: Props) {
  const [selectedId, setSelectedId] = useState<string>()
  const [creating, setCreating] = useState(false)
  const adjusted = users.filter((user) => Object.keys(user.overrides).length > 0)
  return (
    <>
      <ListView
        items={users}
        itemKey={(user) => user.id}
        search={(user) => `${user.email} ${user.plan}`}
        empty={{ icon: Users, title: 'Aucun utilisateur' }}
        actions={
          <>
            {adjusted.length > 0 && (
              <Button variant="outline" onClick={() => void resetLimits(adjusted, reload)}>
                <RotateCcw /> Remettre les limites des offres
              </Button>
            )}
            <Button onClick={() => setCreating(true)}>
              <UserPlus /> Nouvel utilisateur
            </Button>
          </>
        }
        filters={[
          { label: 'Offre', options: choicesOf(users, (user) => user.plan), match: (user, value) => user.plan === value },
          {
            label: 'État',
            options: [
              { value: 'active', label: 'Actif' },
              { value: 'suspended', label: 'Suspendu' },
            ],
            match: (user, value) => user.status === value,
          },
          {
            label: 'Rôle',
            options: [
              { value: 'admin', label: 'Administrateur' },
              { value: 'user', label: 'Utilisateur' },
            ],
            match: (user, value) => user.role === value,
          },
        ]}
        columns={[
          {
            header: 'Utilisateur',
            sort: byText((user) => user.email),
            cell: (user) => (
              <>
                <span className="font-medium">{user.email}</span>
                {user.role === 'admin' && <span className="text-muted-foreground block text-xs">Administrateur</span>}
              </>
            ),
          },
          {
            header: 'Offre',
            sort: byText((user) => user.plan),
            cell: (user) => (
              <>
                {user.plan}
                {Object.keys(user.overrides).length > 0 && (
                  <span className="text-muted-foreground block text-xs">Limites ajustées</span>
                )}
              </>
            ),
          },
          {
            header: 'État',
            sort: byText((user) => user.status),
            cell: (user) => (
              <>
                <StatusBadge status={user.status} />
                {user.suspendReason && <span className="text-muted-foreground block text-xs">{user.suspendReason}</span>}
              </>
            ),
          },
          {
            header: 'Mémoire',
            className: RIGHT,
            sort: byNumber((user) => user.usage.memory_mb),
            cell: (user) => `${formatMb(user.usage.memory_mb)} sur ${formatMb(user.limits.memoryMb)}`,
          },
          {
            header: 'Disque',
            className: RIGHT,
            sort: byNumber((user) => user.usage.disk_mb),
            cell: (user) => `${formatMb(user.usage.disk_mb)} sur ${formatMb(user.limits.diskMb)}`,
          },
          {
            header: 'Fin d’abonnement',
            className: RIGHT,
            sort: byText((user) => user.paidUntil ?? '9999'),
            cell: (user) => (user.paidUntil ? formatDay(user.paidUntil) : 'Sans fin'),
          },
          {
            header: 'Actions',
            className: 'text-right',
            cell: (user) => (
              <Button variant="outline" size="sm" aria-label={`Gérer ${user.email}`} onClick={() => setSelectedId(user.id)}>
                Gérer
              </Button>
            ),
          },
        ]}
      />
      <UserSheet
        user={users.find((user) => user.id === selectedId)}
        plans={plans}
        reload={reload}
        onClose={() => setSelectedId(undefined)}
      />
      <NewUserDialog open={creating} onOpenChange={setCreating} plans={plans} reload={reload} />
    </>
  )
}
