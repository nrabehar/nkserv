import type { Me, Project } from '@/api/types'
import { CapacityBar } from '@/components/common/CapacityBar'
import { Card, CardContent } from '@/components/ui/card'
import { formatMb, formatNumber } from '@/lib/format'
import { diskSegments, memorySegments } from './budget.ts'

export function ResourceSummary({ me, projects }: { me: Me; projects: Project[] }) {
  const { limits, usage, now } = me
  const counters = [
    { label: 'Processeur utilisé', value: formatNumber(now.cpu, 2), max: `${formatNumber(limits.cpu, 2)} cœurs` },
    { label: 'Services', value: usage.services, max: limits.services },
    { label: 'Minutes de construction', value: formatNumber(usage.build_minutes), max: `${limits.buildMinutes} ce mois` },
    { label: 'Trafic sortant', value: formatNumber(usage.egress_gb, 2), max: `${limits.egressGb} Go ce mois` },
  ]
  return (
    <Card>
      <CardContent className="grid gap-6">
        <div className="grid gap-6 lg:grid-cols-2">
          <CapacityBar title="Mémoire réservée" segments={memorySegments(projects)} max={limits.memoryMb} format={formatMb} />
          <CapacityBar title="Disque" segments={diskSegments(me)} max={limits.diskMb} format={formatMb} />
        </div>
        <dl className="grid grid-cols-2 gap-4 border-t pt-4 md:grid-cols-4">
          {counters.map((counter) => (
            <div key={counter.label}>
              <dt className="text-muted-foreground text-xs">{counter.label}</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">
                {counter.value} <span className="text-muted-foreground text-xs font-normal">sur {counter.max}</span>
              </dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  )
}
