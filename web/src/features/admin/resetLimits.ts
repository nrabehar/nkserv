import { api } from '@/api/client'
import type { AdminUser } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { notify, runAction } from '@/lib/feedback'

type Kept = { id: string; email: string; plan: string; over: string[] }
type Result = { reset: string[]; kept: Kept[] }

const PATH = '/admin/limits/reset'
const count = (total: number) => (total > 1 ? `${total} comptes suivent leur offre` : 'Le compte suit son offre')

/** Remet les limites de l'offre. Un compte qui la dépasse déjà n'est changé qu'après accord. */
export async function resetLimits(users: AdminUser[], reload: () => Promise<void>) {
  await runAction(async () => {
    const { reset, kept } = await api.post<Result>(PATH, { ids: users.map((user) => user.id) })
    if (reset.length) notify(count(reset.length))
    await reload()
    if (!kept.length) return
    const accepted = await confirm({
      title: kept.length > 1 ? `${kept.length} comptes dépassent leur offre` : `${kept[0]!.email} dépasse son offre`,
      description:
        kept.map(({ email, plan, over }) => `${email}, offre ${plan} : ${over.join(', ')}.`).join(' ') +
        ' Le plus sûr est de donner une offre plus grande. Sinon, des applications peuvent s’arrêter par manque de mémoire.',
      actionLabel: 'Remettre quand même',
      destructive: true,
    })
    if (!accepted) return
    const forced = await api.post<Result>(PATH, { ids: kept.map(({ id }) => id), force: true })
    notify(count(forced.reset.length))
    await reload()
  })
}
