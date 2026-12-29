import { Laptop, Smartphone } from 'lucide-react'
import { api } from '@/api/client'
import { ListView } from '@/components/common/ListView'
import { Panel } from '@/components/common/Panel'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { runAction } from '@/lib/feedback'
import { formatAgo } from '@/lib/format'
import { describeDevice } from './device.ts'

type Session = { id: string; ip: string | null; userAgent: string | null; lastSeen: string; current: boolean }

export function SessionsPanel() {
  const { data, reload } = useResource<Session[]>('/sessions')
  const close = async (session: Session) => {
    if (await runAction(() => api.delete(`/sessions/${session.id}`), 'Appareil déconnecté')) await reload()
  }
  const closeOthers = async () => {
    if (await runAction(() => api.delete('/sessions'), 'Autres appareils déconnectés')) await reload()
  }
  return (
    <Panel
      title="Appareils connectés"
      description="Les sessions ouvertes sur votre compte."
      action={
        (data?.length ?? 0) > 1 && (
          <Button variant="outline" size="sm" onClick={closeOthers}>
            Déconnecter les autres
          </Button>
        )
      }
    >
      <ListView
        compact
        items={data ?? []}
        itemKey={(session) => session.id}
        search={(session) => `${describeDevice(session.userAgent).name} ${session.ip ?? ''}`}
        empty={{ icon: Laptop, title: 'Aucune session' }}
        sorts={[{ label: 'Activité récente', compare: (a, b) => b.lastSeen.localeCompare(a.lastSeen) }]}
      >
        {(shown) => (
          <ul className="divide-y">
            {shown.map((session) => {
              const { name, mobile } = describeDevice(session.userAgent)
              const Icon = mobile ? Smartphone : Laptop
              return (
                <li key={session.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                  <Icon className="text-muted-foreground size-4 shrink-0" aria-hidden />
                  <div className="min-w-0">
                    <p className="truncate font-medium">{name}</p>
                    <p className="text-muted-foreground truncate text-xs">
                      {session.ip} · {session.current ? 'cet appareil' : formatAgo(session.lastSeen)}
                    </p>
                  </div>
                  {!session.current && (
                    <Button variant="outline" size="sm" className="ml-auto" onClick={() => close(session)}>
                      Déconnecter
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </ListView>
    </Panel>
  )
}
