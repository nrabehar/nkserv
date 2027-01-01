import { Undo2, UserCog } from 'lucide-react'
import { api } from '@/api/client'
import type { Me } from '@/api/types'
import { Button } from '@/components/ui/button'
import { runAction } from '@/lib/feedback'
import { switchAccount } from '@/lib/switchAccount'

/** Visible sur toutes les pages : un administrateur ne doit jamais croire qu'il est sur son propre compte. */
export function ActingBanner({ me }: { me: Me }) {
  const leave = async () => {
    if (await runAction(() => api.post('/acting/stop'))) switchAccount('admin')
  }
  return (
    <div role="status" className="bg-primary text-primary-foreground flex flex-none items-center gap-3 px-4 py-1.5 text-sm">
      <UserCog className="size-4 flex-none" aria-hidden />
      <span className="min-w-0 flex-1 truncate">
        Vous gérez le compte de <strong className="font-semibold">{me.email}</strong>
      </span>
      <Button size="sm" variant="secondary" onClick={() => void leave()}>
        <Undo2 /> Revenir à mon compte
      </Button>
    </div>
  )
}
