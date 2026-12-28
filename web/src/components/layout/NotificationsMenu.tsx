import { Bell } from 'lucide-react'
import { api } from '@/api/client'
import type { Me } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { runAction } from '@/lib/feedback'
import { formatAgo } from '@/lib/format'

export function NotificationsMenu({ me, onChange }: { me: Me; onChange: () => void }) {
  const unread = me.notifications.filter((notification) => !notification.read).length
  const markRead = async () => {
    if (await runAction(() => api.post('/notifications/read'))) onChange()
  }
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="relative"
            aria-label={unread ? `Notifications : ${unread} non lues` : 'Notifications'}
          />
        }
      >
        <Bell />
        {unread > 0 && <span className="bg-destructive absolute top-1 right-1 size-2 rounded-full" />}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-sm font-medium">Notifications</span>
          {unread > 0 && (
            <Button variant="link" size="sm" onClick={markRead}>
              Tout marquer comme lu
            </Button>
          )}
        </div>
        <ul className="max-h-80 overflow-auto">
          {me.notifications.map((notification) => (
            <li key={notification.id} className="flex gap-2 border-b px-3 py-2.5 text-sm last:border-0">
              <span
                className={notification.read ? 'mt-1.5 size-2 shrink-0' : 'bg-destructive mt-1.5 size-2 shrink-0 rounded-full'}
              />
              <span>
                {notification.message}
                <span className="text-muted-foreground block text-xs">{formatAgo(notification.at)}</span>
              </span>
            </li>
          ))}
          {!me.notifications.length && <li className="text-muted-foreground px-3 py-6 text-center text-sm">Rien à signaler.</li>}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
