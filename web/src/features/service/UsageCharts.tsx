import { ChartLine } from 'lucide-react'
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import type { ServiceDetail } from '@/api/types'
import { EmptyState } from '@/components/common/EmptyState'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart'
import { useResource } from '@/hooks/useResource'
import type { LivePoint } from '@/components/common/UsageStats'
import { formatBytes, formatMb, formatNumber, formatRate, formatShare } from '@/lib/format'

const CONFIG = {
  cpu: { label: 'Processeur', color: 'var(--chart-1)' },
  memoryMb: { label: 'Mémoire', color: 'var(--chart-2)' },
  netIn: { label: 'Reçu', color: 'var(--chart-1)' },
  netOut: { label: 'Envoyé', color: 'var(--chart-2)' },
  diskRead: { label: 'Lu', color: 'var(--chart-1)' },
  diskWrite: { label: 'Écrit', color: 'var(--chart-2)' },
} satisfies ChartConfig

export function UsageCharts({ service }: { service: ServiceDetail }) {
  const { data } = useResource<{ points: LivePoint[]; month: { in: number; out: number } }>(
    `/services/${service.id}/metrics`,
    1000,
  )
  const points = data?.points ?? []
  const time = (at: string) => new Date(at).toLocaleTimeString('fr-FR')
  type Key = keyof typeof CONFIG
  const last = points.at(-1) ?? { cpu: 0, memoryMb: 0, netIn: 0, netOut: 0, diskRead: 0, diskWrite: 0 }
  const cpu = (value: number) => `${formatNumber(value, value < 0.1 ? 4 : 2)} cœur`
  // Une mesure par bloc : sa valeur, sa limite et sa courbe, sans rien des deux autres.
  const block = (title: string, value: string, note: string, keys: Key[], floor: number, format: (v: number) => string) => (
    <Card className="min-w-0">
      <CardHeader>
        <CardDescription>
          <h2>{title}</h2>
        </CardDescription>
        <CardTitle className="text-foreground text-xl font-semibold tabular-nums">{value}</CardTitle>
        <CardDescription className="text-xs">{note}</CardDescription>
      </CardHeader>
      <CardContent>
        {points.length > 1 ? (
          <ChartContainer config={CONFIG} className="aspect-auto h-48 w-full">
            <AreaChart data={points} accessibilityLayer>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="at" tickLine={false} axisLine={false} tickMargin={8} minTickGap={32} tickFormatter={time} />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={96}
                tickFormatter={format}
                // Au repos, le processeur frôle zéro : sans échelle minimale, tous les repères afficheraient 0.
                domain={[0, (max: number) => Math.max(max, floor)]}
              />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    labelFormatter={(_, payload) => time(String(payload[0]?.payload.at))}
                    formatter={(entry) => format(Number(entry))}
                  />
                }
              />
              {keys.map((key) => (
                <Area
                  key={key}
                  isAnimationActive={false}
                  dataKey={key}
                  stroke={`var(--color-${key})`}
                  fill={`var(--color-${key})`}
                  fillOpacity={0.15}
                />
              ))}
            </AreaChart>
          </ChartContainer>
        ) : (
          <EmptyState icon={ChartLine} title="Pas encore de mesures" />
        )}
      </CardContent>
    </Card>
  )
  return (
    <div className="grid gap-3 @3xl:col-span-2">
      <div className="grid gap-4 @3xl:grid-cols-2">
        {block(
          'Processeur',
          formatShare(last.cpu, service.cpu),
          `Limite : ${formatNumber(service.cpu, 2)} cœur`,
          ['cpu'],
          0.01,
          cpu,
        )}
        {block(
          'Mémoire',
          formatMb(last.memoryMb),
          `Limite : ${formatMb(service.memoryMb * service.replicas)}`,
          ['memoryMb'],
          1,
          formatMb,
        )}
        {block(
          'Réseau',
          `↓ ${formatRate(last.netIn)}  ↑ ${formatRate(last.netOut)}`,
          data ? `Ce mois : ${formatBytes(data.month.in)} reçus, ${formatBytes(data.month.out)} envoyés` : '',
          ['netIn', 'netOut'],
          1024,
          formatRate,
        )}
        {block(
          'Disque',
          `Lu ${formatRate(last.diskRead)}  Écrit ${formatRate(last.diskWrite)}`,
          'Lecture et écriture des conteneurs',
          ['diskRead', 'diskWrite'],
          1024,
          formatRate,
        )}
      </div>
    </div>
  )
}
