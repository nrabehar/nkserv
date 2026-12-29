import { Container, RotateCw, ScrollText, SquareTerminal } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import type { Me } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { Combo } from '@/components/common/Combo'
import { byText, choicesOf, ListView } from '@/components/common/ListView'
import { Loading } from '@/components/common/Loading'
import { PageHeader } from '@/components/common/PageHeader'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { href } from '@/hooks/useRoute'
import { runAction } from '@/lib/feedback'
import { formatAgo, formatBytes, formatNumber } from '@/lib/format'

type Running = {
  id: string
  serviceId: string
  service: string
  project: string
  access: 'owner' | 'developer' | 'viewer'
  owner?: string
  unit: string
  image: string
  state: string
  health: string | null
  startedAt: string | null
  restarts: number
  cpu: number
  memoryBytes: number
  received: number
  sent: number
  read: number
  written: number
}

export function ContainersPage({ me }: { me: Me }) {
  const [scope, setScope] = useState('')
  const { data, error, reload } = useResource<Running[]>(`/containers${scope === 'all' ? '?all=1' : ''}`, 5000)
  return (
    <>
      <PageHeader title="Conteneurs" />
      {!data ? (
        <Loading error={error} onRetry={reload} />
      ) : (
        <ListView
          items={data}
          itemKey={(entry) => entry.id}
          search={(entry) => `${entry.service} ${entry.unit} ${entry.project} ${entry.owner ?? ''} ${entry.image} ${entry.id}`}
          empty={{ icon: Container, title: 'Aucun conteneur', description: 'Déployez un service pour en voir ici.' }}
          actions={
            me.role === 'admin' && (
              <Combo
                aria-label="Portée"
                className="w-52"
                value={scope}
                onChange={setScope}
                options={[
                  { value: '', label: 'Les miens' },
                  { value: 'all', label: 'Toute la plateforme' },
                ]}
              />
            )
          }
          filters={[
            {
              label: 'État',
              options: [
                { value: 'running', label: 'En marche' },
                { value: 'stopped', label: 'Arrêtés' },
              ],
              match: (entry, value) => (entry.state === 'running') === (value === 'running'),
            },
            {
              label: 'Projet',
              options: choicesOf(data, (entry) => entry.project),
              match: (entry, value) => entry.project === value,
            },
          ]}
          sorts={[
            { label: 'Par nom', compare: byText((entry) => entry.service) },
            { label: 'Mémoire la plus haute', compare: (a, b) => b.memoryBytes - a.memoryBytes },
            { label: 'Processeur le plus haut', compare: (a, b) => b.cpu - a.cpu },
            { label: 'Redémarrages', compare: (a, b) => b.restarts - a.restarts },
          ]}
        >
          {(shown) => (
            <ul className="divide-y">
              {shown.map((entry) => (
                <Row key={entry.id} entry={entry} reload={reload} />
              ))}
            </ul>
          )}
        </ListView>
      )}
    </>
  )
}

function Row({ entry, reload }: { entry: Running; reload: () => Promise<void> }) {
  const writes = entry.access !== 'viewer' && !entry.owner
  const restart = async () => {
    const accepted = await confirm({
      title: `Redémarrer ${entry.service} ?`,
      description: 'Le service est interrompu quelques secondes.',
      actionLabel: 'Redémarrer',
    })
    if (accepted && (await runAction(() => api.post(`/services/${entry.serviceId}/restart`), 'Service redémarré'))) await reload()
  }
  const details = [
    ['Processeur', `${formatNumber(entry.cpu, 2)} cœur`],
    ['Mémoire', formatBytes(entry.memoryBytes)],
    ['Réseau reçu et envoyé', `${formatBytes(entry.received)} / ${formatBytes(entry.sent)}`],
    ['Disque lu et écrit', `${formatBytes(entry.read)} / ${formatBytes(entry.written)}`],
  ]
  return (
    <li className="grid gap-3 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge status={entry.state === 'running' ? 'en marche' : 'arrêté'} />
        <div className="min-w-0 flex-1">
          <a href={href('service', entry.serviceId)} className="block truncate text-sm font-medium">
            {entry.service}
            {entry.unit !== entry.service && <span className="font-normal"> / {entry.unit}</span>}{' '}
            <span className="text-muted-foreground font-normal">
              {entry.project}
              {entry.owner ? `, ${entry.owner}` : ''}
            </span>
          </a>
          <p className="text-muted-foreground truncate text-xs">
            <span className="font-mono">{entry.id.slice(0, 12)}</span>
            {entry.startedAt ? `, démarré ${formatAgo(entry.startedAt)}` : ''}
            {entry.health ? `, contrôle de santé ${entry.health === 'healthy' ? 'réussi' : 'en échec'}` : ''}
            {entry.restarts ? `, ${entry.restarts} redémarrages` : ''}
          </p>
        </div>
        {!entry.owner && (
          <div className="flex gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Journaux de ${entry.service}`}
              render={<a href={href('service', entry.serviceId, 'journaux')} />}
              nativeButton={false}
            >
              <ScrollText />
            </Button>
            {writes && (
              <>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Terminal de ${entry.service}`}
                  render={<a href={href('service', entry.serviceId, 'terminal')} />}
                  nativeButton={false}
                >
                  <SquareTerminal />
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label={`Redémarrer ${entry.service}`} onClick={restart}>
                  <RotateCw />
                </Button>
              </>
            )}
          </div>
        )}
      </div>
      {entry.state === 'running' && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs lg:grid-cols-4">
          {details.map(([label, value]) => (
            <div key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-mono tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  )
}
