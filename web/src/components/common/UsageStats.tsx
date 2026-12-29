import { formatMb, formatNumber, formatRate, formatShare } from '@/lib/format'
import { Sparkline } from './Sparkline.tsx'
import { Stat } from './Stat.tsx'

export type LivePoint = {
  at: string
  cpu: number
  memoryMb: number
  netIn: number
  netOut: number
  diskRead: number
  diskWrite: number
}

type Props = { points: LivePoint[]; cpu: number; memoryMb: number }

/** Processeur, mémoire, réseau et disque à l'instant, avec leur tendance. */
export function UsageStats({ points, cpu, memoryMb }: Props) {
  const last = points.at(-1) ?? { cpu: 0, memoryMb: 0, netIn: 0, netOut: 0, diskRead: 0, diskWrite: 0 }
  const series = (key: keyof Omit<LivePoint, 'at'>) => points.map((point) => point[key])
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
      <Stat
        label="Processeur"
        value={formatShare(last.cpu, cpu)}
        note={`${formatNumber(last.cpu, 3)} sur ${formatNumber(cpu, 2)} cœur`}
        alert={last.cpu >= cpu * 0.9}
      >
        <Sparkline values={series('cpu')} />
      </Stat>
      <Stat
        label="Mémoire"
        value={formatMb(last.memoryMb)}
        note={`sur ${formatMb(memoryMb)}`}
        alert={last.memoryMb >= memoryMb * 0.9}
      >
        <Sparkline values={series('memoryMb')} max={memoryMb} />
      </Stat>
      <Stat label="Réseau reçu" value={formatRate(last.netIn)}>
        <Sparkline values={series('netIn')} />
      </Stat>
      <Stat label="Réseau envoyé" value={formatRate(last.netOut)}>
        <Sparkline values={series('netOut')} className="text-chart-2" />
      </Stat>
      <Stat label="Disque lu" value={formatRate(last.diskRead)}>
        <Sparkline values={series('diskRead')} />
      </Stat>
      <Stat label="Disque écrit" value={formatRate(last.diskWrite)}>
        <Sparkline values={series('diskWrite')} className="text-chart-2" />
      </Stat>
    </div>
  )
}
