import { Activity } from 'lucide-react'
import type { Me, Project } from '@/api/types'
import { byNumber, byText, choicesOf, ListView } from '@/components/common/ListView'
import { Loading } from '@/components/common/Loading'
import { PageHeader } from '@/components/common/PageHeader'
import { Sparkline } from '@/components/common/Sparkline'
import { StatusBadge } from '@/components/common/StatusBadge'
import { type LivePoint, UsageStats } from '@/components/common/UsageStats'
import { useResource } from '@/hooks/useResource'
import { href } from '@/hooks/useRoute'
import { formatBytes, formatMb, formatRate, formatShare } from '@/lib/format'

type Measure = Exclude<keyof LivePoint, 'at'>
type Live = { services: Record<string, LivePoint[]>; month: { in: number; out: number } }

/** Somme des services, alignée sur la mesure la plus récente. */
function total(series: LivePoint[][]): LivePoint[] {
  const length = Math.max(0, ...series.map((points) => points.length))
  return Array.from({ length }, (_, index) => {
    const sum = { at: '', cpu: 0, memoryMb: 0, netIn: 0, netOut: 0, diskRead: 0, diskWrite: 0 }
    for (const points of series) {
      const point = points[points.length - length + index]
      if (!point) continue
      sum.cpu += point.cpu
      sum.memoryMb += point.memoryMb
      sum.netIn += point.netIn
      sum.netOut += point.netOut
      sum.diskRead += point.diskRead
      sum.diskWrite += point.diskWrite
    }
    return sum
  })
}

export function MonitoringPage({ me }: { me: Me }) {
  const { data: projects, error, reload } = useResource<Project[]>('/projects', 5000)
  const { data: live } = useResource<Live>('/live', 1000)
  if (!projects) return <Loading error={error} onRetry={reload} />
  const running = projects
    .flatMap((project) => project.services.map((service) => ({ ...service, project: project.name, shared: !!project.owner })))
    .filter((service) => service.desired === 'running' && service.currentDeployment)
    .sort((a, b) => b.now.memoryMb - a.now.memoryMb)
  // La limite de l'offre ne compte que les services du compte, pas ceux des projets partagés.
  const own = running.filter((service) => !service.shared).map((service) => live?.services[service.id] ?? [])
  const latest = (id: string, key: Measure) => live?.services[id]?.at(-1)?.[key] ?? 0
  const measure = (header: string, key: Measure, text: (value: number, service: (typeof running)[number]) => string) => ({
    header,
    className: 'w-[13%]',
    sort: byNumber((service: (typeof running)[number]) => latest(service.id, key)),
    cell: (service: (typeof running)[number]) => (
      <>
        <span className="tabular-nums">{text(latest(service.id, key), service)}</span>
        <Sparkline values={(live?.services[service.id] ?? []).map((point) => point[key])} className="h-6" />
      </>
    ),
  })
  return (
    <>
      <PageHeader
        title="Surveillance"
        description={live && `Ce mois : ${formatBytes(live.month.in)} reçus, ${formatBytes(live.month.out)} envoyés`}
      />
      <UsageStats points={total(own)} cpu={me.limits.cpu} memoryMb={me.limits.memoryMb} />
      <ListView
        items={running}
        itemKey={(service) => service.id}
        search={(service) => `${service.name} ${service.project}`}
        empty={{ icon: Activity, title: 'Rien en marche' }}
        filters={[
          {
            label: 'Projet',
            options: choicesOf(running, (service) => service.project),
            match: (service, value) => service.project === value,
          },
        ]}
        columns={[
          {
            header: 'Service',
            sort: byText((service) => service.name),
            cell: (service) => (
              <a href={href('service', service.id)} className="grid gap-1 font-medium hover:underline">
                <span>
                  {service.name} <span className="text-muted-foreground text-xs font-normal">{service.project}</span>
                </span>
                <StatusBadge status={service.state} />
              </a>
            ),
          },
          measure('Processeur', 'cpu', (value, service) => formatShare(value, service.cpu)),
          measure(
            'Mémoire',
            'memoryMb',
            (value, service) => `${formatMb(value)} / ${formatMb(service.memoryMb * service.replicas)}`,
          ),
          measure('Reçu', 'netIn', formatRate),
          measure('Envoyé', 'netOut', formatRate),
          measure('Disque lu', 'diskRead', formatRate),
          measure('Disque écrit', 'diskWrite', formatRate),
        ]}
      />
    </>
  )
}
