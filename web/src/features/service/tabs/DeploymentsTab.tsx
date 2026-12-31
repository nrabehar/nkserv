import { cn } from 'cn'
import { MoreVertical, Rocket, RotateCcw, ScrollText, X } from 'lucide-react'
import { api } from '@/api/client'
import type { Deployment } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { choicesOf, ListView } from '@/components/common/ListView'
import { LogViewer } from '@/components/common/LogViewer'
import { StatusBadge, statusOf, type Tone } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { href, navigate } from '@/hooks/useRoute'
import { runAction } from '@/lib/feedback'
import { formatAgo, formatDate, formatDuration } from '@/lib/format'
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
        bare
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
          <ul className="grid gap-2">
            {shown.map((deployment) => (
              <DeploymentRow key={deployment.id} deployment={deployment} service={service} reload={reload} />
            ))}
          </ul>
        )}
      </ListView>
    </>
  )
}

const TITLES: Record<string, string> = {
  création: 'Premier déploiement',
  manuel: 'Déploiement manuel',
  webhook: 'Déploiement après un push',
}
const BADGES: Record<Tone, string> = {
  success: 'bg-success/15 text-success',
  warning: 'bg-warning/15 text-warning',
  danger: 'bg-destructive/15 text-destructive',
  neutral: 'bg-muted text-muted-foreground',
}

const when = ({ createdAt, startedAt, finishedAt }: Deployment) =>
  formatAgo(createdAt) + (startedAt && finishedAt ? `, en ${formatDuration(startedAt, finishedAt)}` : '')
const describe = (deployment: Deployment) => `${TRIGGER_LABELS[deployment.trigger] ?? deployment.trigger}, ${when(deployment)}`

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
  const open = href('service', service.id, 'deploiements', deployment.id)
  const { tone, label } = statusOf(deployment.status)
  return (
    <li className="app-sheet relative flex items-center gap-4 px-4 py-3 transition-colors hover:bg-(--card-hover)">
      <span
        className={cn(
          'w-24 flex-none rounded-md px-2 py-1 text-center text-[11px] font-medium tracking-wide uppercase @max-md:w-auto',
          BADGES[tone],
        )}
      >
        {label}
      </span>
      <div className="min-w-0 flex-1">
        {/* Le lien couvre toute la carte : un clic montre le journal. */}
        <a href={open} className="block truncate text-sm font-medium after:absolute after:inset-0">
          {TITLES[deployment.trigger] ?? TRIGGER_LABELS[deployment.trigger] ?? deployment.trigger}
          {current && <span className="text-muted-foreground font-normal"> · version actuelle</span>}
        </a>
        <p className="text-muted-foreground truncate text-xs" title={formatDate(deployment.createdAt)}>
          {when(deployment)}
          <span className="font-mono"> · {(deployment.ref ?? deployment.image).slice(0, 60)}</span>
        </p>
        {deployment.error && <p className="text-destructive text-xs break-words">{deployment.error}</p>}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="outline" size="icon-sm" className="relative z-10" aria-label="Actions du déploiement" />}
        >
          <MoreVertical />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onClick={() => navigate('service', service.id, 'deploiements', deployment.id)}>
            <ScrollText /> Voir le journal
          </DropdownMenuItem>
          {service.access !== 'viewer' && canRollback && (
            <DropdownMenuItem onClick={() => void rollback()}>
              <RotateCcw /> Revenir à cette version
            </DropdownMenuItem>
          )}
          {service.access !== 'viewer' && PENDING_STATUSES.includes(deployment.status) && (
            <DropdownMenuItem variant="destructive" onClick={() => void cancel()}>
              <X /> Annuler
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}
