import { ArrowLeft, Rocket, RotateCcw, ScrollText, X } from 'lucide-react'
import { api } from '@/api/client'
import type { Deployment } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { EmptyState } from '@/components/common/EmptyState'
import { LogViewer } from '@/components/common/LogViewer'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { href } from '@/hooks/useRoute'
import { runAction } from '@/lib/feedback'
import { formatAgo, formatDate } from '@/lib/format'
import { PENDING_STATUSES, TRIGGER_LABELS } from '@/lib/labels'
import type { TabProps } from '../ServicePage.tsx'

export function DeploymentsTab({ service, reload, item }: TabProps) {
  const opened = service.deployments.find((deployment) => deployment.id === item)
  if (item)
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            render={<a href={href('service', service.id, 'deploiements')} />}
            nativeButton={false}
          >
            <ArrowLeft /> Tous les déploiements
          </Button>
          {opened && <StatusBadge status={opened.status} />}
          {opened?.error && <span className="text-destructive text-sm">{opened.error}</span>}
        </div>
        <LogViewer key={item} path={`/deployments/${item}/logs`} name={`${service.name}-deploiement`} />
      </div>
    )
  if (!service.deployments.length)
    return (
      <EmptyState
        icon={Rocket}
        title="Aucun déploiement"
        description="Utilisez « Déployer » en haut de la page pour lancer le premier."
      />
    )

  return (
    <Card className="gap-0 py-0">
      <ul>
        {service.deployments.map((deployment) => (
          <DeploymentRow key={deployment.id} deployment={deployment} service={service} reload={reload} />
        ))}
      </ul>
    </Card>
  )
}

type RowProps = { deployment: Deployment } & Pick<TabProps, 'service' | 'reload'>

function DeploymentRow({ deployment, service, reload }: RowProps) {
  const current = deployment.id === service.currentDeployment
  const canRollback = deployment.status === 'replaced' && (deployment.kept || service.kind !== 'git')
  const cancel = async () => {
    await runAction(() => api.post(`/deployments/${deployment.id}/cancel`), 'Déploiement annulé')
    await reload()
  }
  const rollback = async () => {
    const accepted = await confirm({
      title: 'Revenir à cette version ?',
      description: "Le déploiement automatique sera désactivé pour que le prochain push ne l'écrase pas.",
      actionLabel: 'Revenir à cette version',
    })
    if (!accepted) return
    await runAction(() => api.post(`/services/${service.id}/deploy`, { rollbackTo: deployment.id }), 'Retour lancé')
    await reload()
  }
  return (
    <li className="grid gap-2 border-b p-4 last:border-0 md:grid-cols-[11rem_minmax(0,1fr)_10rem_auto] md:items-center">
      <div>
        <StatusBadge status={deployment.status} />
        {current && <span className="text-muted-foreground mt-1 block text-xs">Version actuelle</span>}
      </div>
      <div className="min-w-0">
        <p className="truncate font-mono text-xs">{(deployment.ref ?? deployment.image).slice(0, 60)}</p>
        {deployment.error && <p className="text-muted-foreground text-xs break-words">{deployment.error}</p>}
      </div>
      <p className="text-muted-foreground text-xs" title={formatDate(deployment.createdAt)}>
        {TRIGGER_LABELS[deployment.trigger] ?? deployment.trigger}, {formatAgo(deployment.createdAt)}
      </p>
      <div className="flex justify-end gap-1">
        {PENDING_STATUSES.includes(deployment.status) && (
          <Button variant="ghost" size="sm" onClick={cancel}>
            <X /> Annuler
          </Button>
        )}
        {canRollback && (
          <Button variant="ghost" size="sm" onClick={rollback}>
            <RotateCcw /> Revenir ici
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          render={<a href={href('service', service.id, 'deploiements', deployment.id)} />}
          nativeButton={false}
        >
          <ScrollText /> Journal
        </Button>
      </div>
    </li>
  )
}
