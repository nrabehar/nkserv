import type { Me, Project } from '@/api/types'
import { Stat } from '@/components/common/Stat'
import { Card, CardContent } from '@/components/ui/card'
import { formatMb, formatNumber } from '@/lib/format'
import { diskSegments, memorySegments } from './budget.ts'

export function ResourceSummary({ me, projects }: { me: Me; projects: Project[] }) {
  const { limits, usage, now } = me
  const counters = [
    {
      label: 'Processeur utilisé',
      value: formatNumber(now.cpu, 2),
      max: `sur ${formatNumber(limits.cpu, 2)} cœur${limits.cpu >= 2 ? 's' : ''}`,
    },
    { label: 'Services', value: usage.services, max: limits.services },
    { label: 'Domaines à vous', value: usage.domains, max: limits.domains },
    { label: 'Mémoire d’un build', value: formatMb(limits.buildMemoryMb), max: 'au plus' },
    { label: 'Durée d’un build', value: formatNumber(limits.buildTimeoutSec / 60, 0), max: 'min au plus' },
  ]
  return (
    <Card>
      <CardContent className="grid gap-6">
        <div className="grid gap-3 lg:grid-cols-2">
          {[
            { label: 'Mémoire réservée', parts: memorySegments(projects), max: limits.memoryMb },
            { label: 'Disque', parts: diskSegments(me), max: limits.diskMb },
          ].map(({ label, parts, max }) => {
            const used = parts.reduce((total, part) => total + part.value, 0)
            return (
              <Stat key={label} label={label} value={formatMb(used)} note={`sur ${formatMb(max)}`} alert={used > max}>
                <ul className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
                  {parts
                    .filter((part) => part.value > 0)
                    .map((part) => (
                      <li key={part.label}>
                        {part.label} <span className="text-foreground tabular-nums">{formatMb(part.value)}</span>
                      </li>
                    ))}
                </ul>
              </Stat>
            )
          })}
        </div>
        <dl className="grid grid-cols-2 gap-4 border-t pt-4 md:grid-cols-5">
          {counters.map((counter) => (
            <div key={counter.label}>
              <dt className="text-muted-foreground text-xs">{counter.label}</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">
                {counter.value}{' '}
                <span className="text-muted-foreground text-xs font-normal">
                  {typeof counter.max === 'number' ? `sur ${counter.max}` : counter.max}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  )
}
