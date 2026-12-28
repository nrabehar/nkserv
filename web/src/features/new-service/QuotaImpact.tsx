import type { Me, Project } from '@/api/types'
import { CapacityBar } from '@/components/common/CapacityBar'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { diskSegments, memorySegments } from '@/features/overview/budget'
import { formatMb, formatNumber } from '@/lib/format'

type Props = { me: Me; projects: Project[]; memoryMb: number; cpu: number; volumeMb: number }

/** Ce que le service ajoutera à la consommation, visible avant de le créer. */
export function QuotaImpact({ me, projects, memoryMb, cpu, volumeMb }: Props) {
  const { limits, usage } = me
  const problems = [
    usage.services >= limits.services && `Vous avez déjà ${usage.services} services, le maximum de votre offre.`,
    usage.memory_mb + memoryMb > limits.memoryMb && 'La mémoire demandée dépasse ce qui reste.',
    usage.disk_mb + volumeMb > limits.diskMb && 'Le volume demandé dépasse le disque restant.',
    cpu > limits.cpu && `Un service ne peut pas dépasser ${formatNumber(limits.cpu, 2)} cœurs.`,
  ].filter((problem) => typeof problem === 'string')
  return (
    <Card className="lg:sticky lg:top-20">
      <CardHeader>
        <CardTitle>
          <h2>Effet sur votre offre</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-5">
        <CapacityBar
          title="Mémoire"
          segments={memorySegments(projects)}
          preview={memoryMb}
          max={limits.memoryMb}
          format={formatMb}
        />
        <CapacityBar title="Disque" segments={diskSegments(me)} preview={volumeMb} max={limits.diskMb} format={formatMb} />
        <dl className="grid gap-2 border-t pt-4 text-sm">
          <Line label="Services après création" value={`${usage.services + 1} sur ${limits.services}`} />
          <Line label="Processeur maximal" value={`${formatNumber(cpu, 2)} sur ${formatNumber(limits.cpu, 2)} cœurs`} />
        </dl>
        <p role="status" className="text-destructive text-sm empty:hidden">
          {problems.join(' ')}
        </p>
      </CardContent>
    </Card>
  )
}

const Line = ({ label, value }: { label: string; value: string }) => (
  <div className="flex justify-between gap-3">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="font-mono text-xs tabular-nums">{value}</dd>
  </div>
)
