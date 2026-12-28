import { DatabaseBackup, HardDrive, RotateCcw, Trash2 } from 'lucide-react'
import { api } from '@/api/client'
import type { Backup } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { EmptyState } from '@/components/common/EmptyState'
import { Panel } from '@/components/common/Panel'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { runAction } from '@/lib/feedback'
import { formatDate, formatMb } from '@/lib/format'
import type { TabProps } from '../ServicePage.tsx'

export function DataTab({ service, reload }: TabProps) {
  return (
    <div className="space-y-4">
      <Panel title="Volumes" description="Les dossiers conservés d'un déploiement à l'autre.">
        {service.volumes.length ? (
          <ul className="grid gap-5">
            {service.volumes.map((volume) => (
              <li key={volume.id} className="grid gap-2">
                <div className="flex flex-wrap justify-between gap-2 text-sm">
                  <span>
                    {volume.name} <code className="text-muted-foreground font-mono text-xs">{volume.path}</code>
                  </span>
                  <span className="text-muted-foreground font-mono text-xs tabular-nums">
                    {formatMb(volume.usedMb)} sur {formatMb(volume.sizeMb)}
                  </span>
                </div>
                <Progress value={Math.min(100, (volume.usedMb / volume.sizeMb) * 100)} aria-label={`Volume ${volume.name}`} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={HardDrive}
            title="Aucun volume"
            description="Les fichiers écrits par ce service sont perdus à chaque déploiement."
          />
        )}
      </Panel>
      {service.config.engine === 'postgres' && <Backups serviceId={service.id} backups={service.backups} reload={reload} />}
    </div>
  )
}

function Backups({ serviceId, backups, reload }: { serviceId: string; backups: Backup[]; reload: () => Promise<void> }) {
  const act = async (action: () => Promise<unknown>, success: string) => {
    await runAction(action, success)
    await reload()
  }
  const restore = async (backup: Backup) => {
    const accepted = await confirm({
      title: 'Restaurer cette sauvegarde ?',
      description: `Les données actuelles seront remplacées par celles du ${formatDate(backup.createdAt)}.`,
      actionLabel: 'Restaurer',
      destructive: true,
    })
    if (accepted) await act(() => api.post(`/backups/${backup.id}/restore`), 'Base restaurée')
  }
  const remove = async (backup: Backup) => {
    const accepted = await confirm({
      title: 'Supprimer cette sauvegarde ?',
      description: 'Elle ne pourra plus être restaurée.',
      actionLabel: 'Supprimer',
      destructive: true,
    })
    if (accepted) await act(() => api.delete(`/backups/${backup.id}`), 'Sauvegarde supprimée')
  }
  return (
    <Panel
      title="Sauvegardes"
      description="Gardées sur le même serveur que la base. Elles ne protègent pas d'une panne de disque."
      action={
        <Button size="sm" onClick={() => act(() => api.post(`/services/${serviceId}/backups`), 'Sauvegarde terminée')}>
          <DatabaseBackup /> Sauvegarder
        </Button>
      }
    >
      <ul className="divide-y">
        {backups.map((backup) => (
          <li key={backup.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
            <span>{formatDate(backup.createdAt)}</span>
            {backup.status === 'done' && (
              <span className="text-muted-foreground font-mono text-xs">{formatMb(backup.sizeMb)}</span>
            )}
            {backup.status === 'running' && <StatusBadge status="deploying" />}
            {backup.status === 'failed' && <span className="text-destructive text-xs">Échec : {backup.error}</span>}
            <div className="ml-auto flex gap-1">
              {backup.status === 'done' && (
                <Button variant="outline" size="sm" onClick={() => restore(backup)}>
                  <RotateCcw /> Restaurer
                </Button>
              )}
              <Button variant="ghost" size="icon-sm" aria-label="Supprimer la sauvegarde" onClick={() => remove(backup)}>
                <Trash2 />
              </Button>
            </div>
          </li>
        ))}
        {!backups.length && <li className="text-muted-foreground py-4 text-sm">Aucune sauvegarde.</li>}
      </ul>
    </Panel>
  )
}
