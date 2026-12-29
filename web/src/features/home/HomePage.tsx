import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import type { Me, Project } from '@/api/types'
import { Loading } from '@/components/common/Loading'
import { PageHeader } from '@/components/common/PageHeader'
import { Stat } from '@/components/common/Stat'
import { Button } from '@/components/ui/button'
import { type DeploymentEntry, DeploymentList } from '@/features/deployments/DeploymentList'
import { useResource } from '@/hooks/useResource'
import { href } from '@/hooks/useRoute'
import { formatDay, formatMb } from '@/lib/format'
import { Attention } from './Attention.tsx'

const WEEK = 7 * 86_400_000
const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`

/** L'état de tout ce que vous avez, en un coup d'œil. */
export function HomePage({ me }: { me: Me }) {
  const { data: projects, error, reload } = useResource<Project[]>('/projects', 4000)
  const { data: deployments } = useResource<DeploymentEntry[]>('/deployments', 8000)
  const [openedAt] = useState(() => Date.now())
  if (!projects) return <Loading error={error} onRetry={reload} />
  const services = projects.flatMap((project) => project.services)
  const count = (...states: string[]) => services.filter((service) => states.includes(service.state)).length
  const recent = deployments?.filter((entry) => openedAt - new Date(entry.createdAt).getTime() < WEEK) ?? []
  const failed = recent.filter((entry) => entry.status === 'failed').length
  return (
    <>
      <PageHeader
        title="Accueil"
        description="L'état de vos services et les derniers déploiements."
        actions={
          <Button render={<a href={href('projets')} />} nativeButton={false}>
            Voir les projets <ArrowRight />
          </Button>
        }
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Services" value={services.length} note={plural(projects.length, 'projet')} />
        <Stat label="En marche" value={count('en marche')} note={`${count('arrêté', 'en veille')} à l'arrêt ou en veille`} />
        <Stat
          label="Déploiements sur 7 jours"
          value={recent.length}
          note={failed ? <span className="text-destructive">{plural(failed, 'échec')}</span> : 'aucun échec'}
        />
        <Stat
          label="Mémoire utilisée"
          value={formatMb(me.now.memoryMb)}
          note={
            <a href={href('abonnement')}>
              sur {formatMb(me.limits.memoryMb)}, offre {me.plan}
              {me.paidUntil && ` jusqu’au ${formatDay(me.paidUntil)}`}
            </a>
          }
        />
      </div>
      <Attention projects={projects} />
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">Derniers déploiements</h2>
        <a href={href('deploiements')} className="text-muted-foreground hover:text-foreground text-sm">
          Tout voir
        </a>
      </div>
      <DeploymentList entries={deployments ?? []} />
    </>
  )
}
