import { Rocket, RotateCcw, ScrollText, X } from 'lucide-react'
import { api } from '@/api/client'
import type { Deployment } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { choicesOf, ListView } from '@/components/common/ListView'
import { LogViewer } from '@/components/common/LogViewer'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { href, navigate } from '@/hooks/useRoute'
import { runAction } from '@/lib/feedback'
import { formatAgo, formatDate } from '@/lib/format'
import { PENDING_STATUSES, TRIGGER_LABELS } from '@/lib/labels'
import type { TabProps } from '../ServicePage.tsx'

export function DeploymentsTab({ service, reload, item }: TabProps) {
  const opened = service.deployments.find((deployment) => deployment.id === item)
  return (
    <>
      {/* Le détail s'ouvre par-dessus la liste et garde son adresse, qu'on peut partager. */}
      <Dialog open={!!item} onOpenChange={(open) => !open && navigate('service', service.id, 'deploiements')}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-6xl">
          <DialogHeader>
            <DialogTitle>Déploiement</DialogTitle>
            <DialogDescription className="flex flex-wrap items-center gap-3">
              {opened && <StatusBadge status={opened.status} />}
              {opened && <span>{describe(opened)}</span>}
              {opened?.error && <span className="text-destructive">{opened.error}</span>}
            </DialogDescription>
          </DialogHeader>
          {item && <LogViewer key={item} path={`/deployments/${item}/logs`} name={`${service.name}-deploiement`} />}
        </DialogContent>
      </Dialog>
      <ListView
        items={service.deployments}
        itemKey={(deployment) => deployment.id}
        search={(deployment) => `${deployment.ref ?? ''} ${deployment.image} ${deployment.error ?? ''}`}
        empty={{
          icon: Rocket,
          title: 'Aucun déploiement',
          description: 'Utilisez « Déployer » en haut de la page pour lancer le premier.',
        }}
        filters={[
          {
            label: 'État',
            options: [
              { value: 'live', label: 'En ligne' },
              { value: 'failed', label: 'Échecs' },
              { value: 'replaced', label: 'Remplacés' },
              { value: 'canceled', label: 'Annulés' },
            ],
            match: (deployment, value) => deployment.status === value,
          },
          {
            label: 'Origine',
            options: choicesOf(
              service.deployments,
              (deployment) => deployment.trigger,
              (value) => TRIGGER_LABELS[value] ?? value,
            ),
            match: (deployment, value) => deployment.trigger === value,
          },
        ]}
        sorts={[
          { label: 'Les plus récents', compare: (a, b) => b.createdAt.localeCompare(a.createdAt) },
          { label: 'Les plus anciens', compare: (a, b) => a.createdAt.localeCompare(b.createdAt) },
        ]}
      >
        {(shown) => (
          <ul>
            {shown.map((deployment) => (
              <DeploymentRow key={deployment.id} deployment={deployment} service={service} reload={reload} />
            ))}
          </ul>
        )}
      </ListView>
    </>
  )
}

function duration(start: string, end: string) {
  const seconds = Math.max(1, Math.round((Date.parse(end) - Date.parse(start)) / 1000))
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`
}

const describe = (deployment: Deployment) =>
  `${TRIGGER_LABELS[deployment.trigger] ?? deployment.trigger}, ${formatAgo(deployment.createdAt)}` +
  (deployment.startedAt && deployment.finishedAt ? `, en ${duration(deployment.startedAt, deployment.finishedAt)}` : '')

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
    <li className="grid gap-2 border-b p-4 last:border-0 @2xl:grid-cols-[11rem_minmax(0,1fr)_10rem_auto] @2xl:items-center">
      <div>
        <StatusBadge status={deployment.status} />
        {current && <span className="text-muted-foreground mt-1 block text-xs">Version actuelle</span>}
      </div>
      <div className="min-w-0">
        <p className="truncate font-mono text-xs">{(deployment.ref ?? deployment.image).slice(0, 60)}</p>
        {deployment.error && <p className="text-muted-foreground text-xs break-words">{deployment.error}</p>}
      </div>
      <p className="text-muted-foreground text-xs" title={formatDate(deployment.createdAt)}>
        {describe(deployment)}
      </p>
      <div className="flex justify-end gap-1">
        {service.access !== 'viewer' && PENDING_STATUSES.includes(deployment.status) && (
          <Button variant="ghost" size="sm" onClick={cancel}>
            <X /> Annuler
          </Button>
        )}
        {service.access !== 'viewer' && canRollback && (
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
          <ScrollText /> Détails
        </Button>
      </div>
    </li>
  )
}
