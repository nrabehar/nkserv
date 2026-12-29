import { Loading } from '@/components/common/Loading'
import { type DeploymentEntry, DeploymentList } from '@/features/deployments/DeploymentList'
import { useResource } from '@/hooks/useResource'
import type { ViewProps } from './ProjectPage.tsx'

export function DeploymentsView({ project, environment }: ViewProps) {
  const { data, error, reload } = useResource<DeploymentEntry[]>('/deployments', 4000)
  if (!data) return <Loading error={error} onRetry={reload} />
  const ids = new Set(project.services.filter((s) => s.environmentId === environment.id).map((s) => s.id))
  return <DeploymentList entries={data.filter((entry) => ids.has(entry.serviceId))} />
}
