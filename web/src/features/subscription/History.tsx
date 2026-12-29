import { Download, Receipt } from 'lucide-react'
import { byNumber, byText, ListView } from '@/components/common/ListView'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { formatDate, formatDay, formatMoney } from '@/lib/format'
import type { PaymentRequest } from './types.ts'

const offer = (request: PaymentRequest) =>
  request.plan ? `${request.plan}, ${request.months} mois` : 'Crédit de l’ancienne facturation'

export function History({ requests }: { requests: PaymentRequest[] }) {
  return (
    <ListView
      compact
      items={requests}
      itemKey={(request) => request.id}
      search={(request) => `${offer(request)} ${request.reference} ${request.method}`}
      empty={{ icon: Receipt, title: 'Aucun paiement' }}
      filters={[
        {
          label: 'État',
          options: [
            { value: 'pending', label: 'À vérifier' },
            { value: 'approved', label: 'Validés' },
            { value: 'rejected', label: 'Refusés' },
          ],
          match: (request, value) => request.status === value,
        },
      ]}
      columns={[
        {
          header: 'Offre',
          sort: byText(offer),
          cell: (request) => (
            <>
              <span className="font-medium">{offer(request)}</span>
              {request.paidUntil && (
                <span className="text-muted-foreground block text-xs">Jusqu’au {formatDay(request.paidUntil)}</span>
              )}
              {request.reason && <span className="text-destructive block text-xs">{request.reason}</span>}
            </>
          ),
        },
        {
          header: 'Déclaré le',
          className: 'text-muted-foreground text-xs',
          sort: byText((request) => request.createdAt),
          cell: (request) => formatDate(request.createdAt),
        },
        {
          header: 'Référence',
          className: 'text-muted-foreground text-xs',
          cell: (request) => `${request.method}, ${request.reference}`,
        },
        {
          header: 'Montant',
          className: 'font-semibold tabular-nums',
          sort: byNumber((request) => request.amount),
          cell: (request) => formatMoney(request.amount),
        },
        { header: 'État', cell: (request) => <StatusBadge status={request.status} /> },
        {
          header: 'Actions',
          className: 'text-right',
          cell: (request) =>
            request.status === 'approved' && (
              <Button
                variant="ghost"
                size="sm"
                render={<a href={`/api/subscription/payments/${request.id}/receipt`} download />}
                nativeButton={false}
              >
                <Download /> Reçu
              </Button>
            ),
        },
      ]}
    />
  )
}
