import { ArrowRight, LogIn } from 'lucide-react'
import { api } from '@/api/client'
import type { AdminUser, AdminUserService } from '@/api/types'
import { Loading } from '@/components/common/Loading'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { runAction } from '@/lib/feedback'
import { switchAccount } from '@/lib/switchAccount'

/** Les services d'un compte. En ouvrir un fait passer l'administrateur sur ce compte, avec tous ses réglages. */
export function UserServices({ user }: { user: AdminUser }) {
  const { data: services, error, reload } = useResource<AdminUserService[]>(`/admin/users/${user.id}/services`, 5000)
  const manage = async (...page: string[]) => {
    if (await runAction(() => api.post(`/admin/users/${user.id}/act`))) switchAccount(...page)
  }
  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Projets et services</h3>
        <Button size="sm" onClick={() => void manage('projets')}>
          <LogIn /> Gérer ce compte
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">
        Vous réglez ses services comme si vous étiez cette personne. Chaque action est notée à votre nom dans son activité.
      </p>
      {!services && <Loading error={error} onRetry={reload} />}
      {services?.length === 0 && <p className="text-muted-foreground text-sm">Aucun service.</p>}
      {!!services?.length && (
        <ul className="divide-y rounded-lg border">
          {services.map((service) => (
            <li key={service.id}>
              <button
                type="button"
                onClick={() => void manage('service', service.id)}
                className="hover:bg-accent focus-visible:ring-ring flex w-full items-center gap-3 px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset"
              >
                <span className="min-w-0 flex-1 truncate text-sm">
                  <span className="text-muted-foreground">{service.project} / </span>
                  <span className="font-medium">{service.name}</span>
                </span>
                <StatusBadge status={service.state} className="text-xs" />
                <ArrowRight className="text-muted-foreground size-4 flex-none" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
