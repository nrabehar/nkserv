import { MoreHorizontal, Play, Rocket, Square } from 'lucide-react'
import { api } from '@/api/client'
import type { ServiceCardData } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { notify } from '@/lib/feedback'
import { isRunning } from '@/features/service/service-state'

const ACTIONS = {
  deploy: { label: 'Tout déployer', icon: Rocket, done: 'Déploiements lancés' },
  start: { label: 'Tout démarrer', icon: Play, done: 'Services démarrés' },
  stop: { label: 'Tout arrêter', icon: Square, done: 'Services arrêtés' },
} as const

type Action = keyof typeof ACTIONS

/** La même action sur tous les services de l'environnement. Un échec n'arrête pas les autres. */
export function EnvironmentActions({
  environment,
  services,
  reload,
}: {
  environment: string
  services: ServiceCardData[]
  reload: () => Promise<unknown>
}) {
  const targets: Record<Action, ServiceCardData[]> = {
    deploy: services,
    start: services.filter((service) => !isRunning(service) && service.lastDeployment),
    stop: services.filter(isRunning),
  }
  const run = async (action: Action) => {
    const list = targets[action]
    const accepted = await confirm({
      title: `${ACTIONS[action].label} dans ${environment} ?`,
      description: list.map((service) => service.name).join(', '),
      actionLabel: ACTIONS[action].label,
      destructive: action === 'stop',
    })
    if (!accepted) return
    const results = await Promise.allSettled(list.map((service) => api.post(`/services/${service.id}/${action}`)))
    const failed = results.flatMap((result, index) => (result.status === 'rejected' ? [list[index]!.name] : []))
    notify(failed.length ? `Échec pour ${failed.join(', ')}` : ACTIONS[action].done)
    await reload()
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="Actions sur l’environnement" />}>
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {(Object.keys(ACTIONS) as Action[]).map((action) => {
          const { label, icon: Icon } = ACTIONS[action]
          return (
            <DropdownMenuItem
              key={action}
              disabled={!targets[action].length}
              variant={action === 'stop' ? 'destructive' : 'default'}
              onClick={() => run(action)}
            >
              <Icon /> {label}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
