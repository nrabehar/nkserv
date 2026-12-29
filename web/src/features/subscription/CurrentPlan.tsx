import { Card, CardContent } from '@/components/ui/card'
import { formatDay, formatMoney } from '@/lib/format'
import type { Subscription } from './types.ts'

export function CurrentPlan({ subscription }: { subscription: Subscription }) {
  const { plan, price, paidUntil, state, graceDays, requests } = subscription
  const pending = requests.filter((request) => request.status === 'pending').length
  const status = {
    free: 'Sans date de fin.',
    active: paidUntil && `À jour jusqu’au ${formatDay(paidUntil)}.`,
    grace:
      paidUntil &&
      `Terminé le ${formatDay(paidUntil)}. Vos applications s’arrêtent ${graceDays} jours après cette date sans paiement.`,
    expired: paidUntil && `Terminé le ${formatDay(paidUntil)}. Vos applications sont arrêtées, vos données conservées.`,
  }[state]
  const late = state === 'grace' || state === 'expired'
  return (
    <Card>
      <CardContent className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-muted-foreground text-sm">Votre offre</p>
          <p className="text-3xl font-semibold tracking-tight">{plan}</p>
          <p className={late ? 'text-destructive text-sm' : 'text-muted-foreground text-sm'}>{status}</p>
          {pending > 0 && <p className="text-warning text-sm">Un paiement attend la vérification de l’administrateur.</p>}
        </div>
        <p className="text-2xl font-semibold tabular-nums">
          {price ? formatMoney(price) : 'Gratuit'}
          {price > 0 && <span className="text-muted-foreground text-sm font-normal"> par mois</span>}
        </p>
      </CardContent>
    </Card>
  )
}
