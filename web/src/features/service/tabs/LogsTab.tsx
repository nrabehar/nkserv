import { ScrollText } from 'lucide-react'
import { EmptyState } from '@/components/common/EmptyState'
import { LogViewer } from '@/components/common/LogViewer'
import type { TabProps } from '../ServicePage.tsx'

export function LogsTab({ service }: TabProps) {
  if (!service.currentDeployment)
    return (
      <EmptyState
        icon={ScrollText}
        title="Pas encore de journaux"
        description="Ils apparaissent après le premier déploiement réussi."
      />
    )
  return <LogViewer key={service.currentDeployment} path={`/services/${service.id}/logs`} name={service.name} />
}
