import { api } from '@/api/client'
import type { AdminUser } from '@/api/types'
import { Button } from '@/components/ui/button'
import { notify, runAction } from '@/lib/feedback'

const inMonths = (from: string | null, months: number) => {
  const date = new Date(from && new Date(from) > new Date() ? from : Date.now())
  date.setMonth(date.getMonth() + months)
  return date.toISOString()
}

/** Pour offrir du temps ou corriger une date, sans passer par un paiement. */
export function SubscriptionEnd({ user, reload }: { user: AdminUser; reload: () => Promise<void> }) {
  const set = async (paidUntil: string | null) => {
    if (await runAction(() => api.patch(`/admin/users/${user.id}`, { paidUntil }))) {
      notify('Date de fin enregistrée')
      await reload()
    }
  }
  return (
    <div className="grid gap-2">
      <h3 className="font-semibold">Date de fin</h3>
      <div className="flex flex-wrap gap-2">
        {[1, 3, 12].map((months) => (
          <Button key={months} variant="outline" size="sm" onClick={() => set(inMonths(user.paidUntil, months))}>
            Ajouter {months} mois
          </Button>
        ))}
        {user.paidUntil && (
          <>
            <Button variant="outline" size="sm" onClick={() => set(new Date().toISOString())}>
              Terminer maintenant
            </Button>
            <Button variant="ghost" size="sm" onClick={() => set(null)}>
              Sans date de fin
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
