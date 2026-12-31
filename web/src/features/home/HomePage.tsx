import { Boxes, MemoryStick, Rocket, TriangleAlert } from 'lucide-react'
import type { Me, Project } from '@/api/types'
import { Loading } from '@/components/common/Loading'
import { Stat } from '@/components/common/Stat'
import type { DeploymentEntry } from '@/features/deployments/DeploymentList'
import { EmptyCanvas } from '@/features/project/canvas/EmptyCanvas'
import { useResource } from '@/hooks/useResource'
import { href } from '@/hooks/useRoute'
import { formatDay, formatMb } from '@/lib/format'
import { Attention } from './Attention.tsx'
import { greeting } from './greeting.ts'
import { RecentDeployments } from './RecentDeployments.tsx'
import { ServiceTypes } from './ServiceTypes.tsx'

const PENDING = ['queued', 'building', 'deploying']
const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`

/** L'état de tout ce que vous avez, en un coup d'œil. */
export function HomePage({ me }: { me: Me }) {
  const { data: projects, error, reload } = useResource<Project[]>('/projects', 4000)
  const { data: deployments } = useResource<DeploymentEntry[]>('/deployments', 8000)
  if (!projects) return <Loading error={error} onRetry={reload} />
  // Rien encore : on choisit tout de suite quoi mettre en ligne, sans créer de projet d'abord.
  if (!projects.length)
    return (
      <div className="relative min-h-[560px] flex-1">
        <EmptyCanvas canCreate={me.status === 'active'} />
      </div>
    )
  const services = projects.flatMap((project) => project.services)
  const last = (...statuses: string[]) => services.filter((service) => statuses.includes(service.lastDeployment?.status ?? ''))
  const deploying = last(...PENDING)
  const failed = last('failed')
  const names = (list: typeof services, none: string) =>
    list.length
      ? list
          .map((service) => service.name)
          .slice(0, 3)
          .join(', ')
      : none
  return (
    <>
      <h1 className="truncate text-2xl leading-8 font-semibold tracking-tight">{greeting()}</h1>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat
          label="Services"
          icon={Boxes}
          value={services.length}
          note={`Dans ${plural(projects.length, 'projet')}`}
          href={href('services')}
        />
        <Stat
          label="En déploiement"
          icon={Rocket}
          value={deploying.length}
          note={names(deploying, 'Rien en cours')}
          href={href('deploiements')}
        />
        <Stat
          label="En échec"
          icon={TriangleAlert}
          value={failed.length}
          alert={failed.length > 0}
          note={names(failed, 'Tout va bien')}
          href={href('services')}
        />
        <Stat
          label="Mémoire utilisée"
          icon={MemoryStick}
          value={formatMb(me.now.memoryMb)}
          note={`sur ${formatMb(me.limits.memoryMb)}, offre ${me.plan}${me.paidUntil ? ` jusqu’au ${formatDay(me.paidUntil)}` : ''}`}
          href={href('abonnement')}
        />
      </div>
      <Attention projects={projects} />
      <ServiceTypes services={services} />
      <RecentDeployments entries={deployments} />
    </>
  )
}
