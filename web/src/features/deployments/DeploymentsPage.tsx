import { Loading } from '@/components/common/Loading'
import { PageHeader } from '@/components/common/PageHeader'
import { useResource } from '@/hooks/useResource'
import { type DeploymentEntry, DeploymentList } from './DeploymentList.tsx'

export function DeploymentsPage() {
  const { data, error, reload } = useResource<DeploymentEntry[]>('/deployments', 4000)
  if (!data) return <Loading error={error} onRetry={reload} />
  return (
    <>
      <PageHeader title="Déploiements" description="Les 100 derniers, tous projets confondus." />
      <DeploymentList entries={data} />
    </>
  )
}
