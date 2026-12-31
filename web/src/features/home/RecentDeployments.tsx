import { ArrowRight, Rocket } from 'lucide-react'
import { StackedCard } from '@/components/common/StackedCard'
import { StatusBadge } from '@/components/common/StatusBadge'
import type { DeploymentEntry } from '@/features/deployments/DeploymentList'
import { href } from '@/hooks/useRoute'
import { formatAgo, formatDuration } from '@/lib/format'
import { TRIGGER_LABELS } from '@/lib/labels'

const LIMIT = 10

export function RecentDeployments({ entries }: { entries: DeploymentEntry[] | undefined }) {
  return (
    <StackedCard
      title="Déploiements récents"
      icon={Rocket}
      className="p-0"
      action={
        <a href={href('deploiements')} className="hover:text-foreground flex flex-none items-center gap-1 transition-colors">
          Tout voir <ArrowRight className="size-3" />
        </a>
      }
    >
      {!entries?.length ? (
        <p className="text-muted-foreground px-4 py-10 text-center text-sm">{entries ? 'Aucun déploiement' : 'Chargement…'}</p>
      ) : (
        <ul className="divide-y">
          {entries.slice(0, LIMIT).map((entry) => (
            <li key={entry.id}>
              <a
                href={href('service', entry.serviceId, 'deploiements', entry.id)}
                className="hover:bg-muted grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-3 text-sm transition-colors sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_8rem_6rem_8rem]"
              >
                <span className="truncate">
                  <span className="font-semibold">{entry.service}</span>
                  <span className="text-muted-foreground"> · {entry.project}</span>
                </span>
                <span className="truncate max-sm:hidden">{TRIGGER_LABELS[entry.trigger] ?? entry.trigger}</span>
                <span>
                  <StatusBadge status={entry.status} />
                </span>
                <span className="text-muted-foreground text-xs tabular-nums max-sm:hidden">
                  {entry.startedAt && entry.finishedAt && formatDuration(entry.startedAt, entry.finishedAt)}
                </span>
                <span className="text-muted-foreground text-right text-xs max-sm:hidden">{formatAgo(entry.createdAt)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </StackedCard>
  )
}
