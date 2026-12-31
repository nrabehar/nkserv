import { DatabaseBackup, Download, HardDrive, RotateCcw, Trash2 } from 'lucide-react'
import { api } from '@/api/client'
import type { Backup } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { DialogButton } from '@/components/common/DialogButton'
import { EmptyState } from '@/components/common/EmptyState'
import { byNumber, byText, ListView } from '@/components/common/ListView'
import { ImportPanel } from '../ImportPanel.tsx'
import { BackupSchedule } from '../BackupSchedule.tsx'
import { Panel } from '@/components/common/Panel'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { runAction } from '@/lib/feedback'
import { formatDate, formatMb } from '@/lib/format'
import type { TabProps } from '../ServicePage.tsx'

const dumps = (service: TabProps['service']) => ['postgres', 'mysql', 'mariadb', 'mongodb'].includes(service.config.engine ?? '')

export function DataTab({ service, reload }: TabProps) {
  return (
    <div className="flex flex-1 flex-col gap-4">
      <Panel title="Volumes" description="Les dossiers conservés d'un déploiement à l'autre.">
        {service.volumes.length ? (
          <ul className="grid gap-3">
            {service.volumes.map((volume) => (
              <li key={volume.id}>
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <span>
                    {volume.name} <span className="text-muted-foreground font-mono text-xs">{volume.path}</span>
                  </span>
                  <span className="tabular-nums">
                    {formatMb(volume.usedMb)} <span className="text-muted-foreground">sur {formatMb(volume.sizeMb)}</span>
                  </span>
                </div>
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
      {(dumps(service) || !!service.volumes.length) && <Backups service={service} reload={reload} />}
    </div>
  )
}

function Backups({ service, reload }: Pick<TabProps, 'service' | 'reload'>) {
  const { id: serviceId, backups } = service
  const owner = service.access === 'owner'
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
  const download = (backup: Backup) =>
    runAction(async () => {
      const { url } = await api.get<{ url: string }>(`/backups/${backup.id}/download`)
      window.location.assign(url)
    })
  const remove = async (backup: Backup) => {
    const accepted = await confirm({
      title: 'Supprimer cette sauvegarde ?',
      description: 'Elle ne pourra plus être restaurée.',
      actionLabel: 'Supprimer',
      destructive: true,
    })
    if (accepted) await act(() => api.delete(`/backups/${backup.id}`), 'Sauvegarde supprimée')
  }
  const volumeName = (backup: Backup) => service.volumes.find((volume) => volume.id === backup.volumeId)?.name ?? ''
  const actions = (
    <>
      {dumps(service) && owner && (
        <DialogButton label="Importer" title="Importer une base" size="default">
          <ImportPanel service={service} reload={reload} />
        </DialogButton>
      )}
      {owner && (
        <DialogButton label="Programmer" title="Sauvegarde automatique" size="default">
          <BackupSchedule service={service} reload={reload} />
        </DialogButton>
      )}
      {dumps(service) && service.access !== 'viewer' && (
        <Button onClick={() => act(() => api.post(`/services/${serviceId}/backups`), 'Sauvegarde terminée')}>
          <DatabaseBackup /> Sauvegarder
        </Button>
      )}
      {!dumps(service) &&
        owner &&
        service.volumes.map((volume) => (
          <Button key={volume.id} onClick={() => act(() => api.post(`/volumes/${volume.id}/backups`), 'Sauvegarde terminée')}>
            <DatabaseBackup /> Sauvegarder {volume.name}
          </Button>
        ))}
    </>
  )
  return (
    <>
      <h2 className="text-sm font-medium">Sauvegardes</h2>
      {!dumps(service) && (
        <p className="text-muted-foreground text-sm">Arrêtez le service avant si ses fichiers changent sans cesse.</p>
      )}
      <ListView
        compact
        items={backups}
        itemKey={(backup) => backup.id}
        search={(backup) => `${formatDate(backup.createdAt)} ${volumeName(backup)}`}
        empty={{ icon: DatabaseBackup, title: 'Aucune sauvegarde' }}
        actions={actions}
        filters={[
          {
            label: 'Résultat',
            options: [
              { value: 'done', label: 'Réussies' },
              { value: 'running', label: 'En cours' },
              { value: 'failed', label: 'Échecs' },
            ],
            match: (backup, value) => backup.status === value,
          },
        ]}
        columns={[
          {
            header: 'Date',
            sort: byText((backup) => backup.createdAt),
            cell: (backup) => formatDate(backup.createdAt),
          },
          { header: 'Volume', className: 'text-muted-foreground', cell: volumeName },
          {
            header: 'Taille',
            className: 'font-mono text-xs',
            sort: byNumber((backup) => backup.sizeMb),
            cell: (backup) => backup.status === 'done' && formatMb(backup.sizeMb),
          },
          {
            header: 'Résultat',
            className: 'text-xs',
            cell: (backup) => (
              <>
                <StatusBadge status={backup.status === 'running' ? 'deploying' : backup.status} />
                {backup.status === 'failed' && <span className="text-destructive block">{backup.error}</span>}
                {backup.offsite && <span className="text-muted-foreground block">Copie externe faite</span>}
                {backup.offsiteError && <span className="text-destructive block">Copie externe : {backup.offsiteError}</span>}
              </>
            ),
          },
          {
            header: 'Actions',
            className: 'text-right',
            cell: (backup) => (
              <span className="inline-flex gap-1">
                {owner && backup.offsite && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Télécharger la copie externe"
                    onClick={() => download(backup)}
                  >
                    <Download />
                  </Button>
                )}
                {owner && backup.status === 'done' && (
                  <Button variant="outline" size="sm" onClick={() => restore(backup)}>
                    <RotateCcw /> Restaurer
                  </Button>
                )}
                {owner && (
                  <Button variant="ghost" size="icon-sm" aria-label="Supprimer la sauvegarde" onClick={() => remove(backup)}>
                    <Trash2 />
                  </Button>
                )}
              </span>
            ),
          },
        ]}
      />
    </>
  )
}
