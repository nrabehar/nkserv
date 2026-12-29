import { ArrowDownUp, Pause, Play } from 'lucide-react'
import { useState } from 'react'
import { byNumber, byText, choicesOf, ListView } from '@/components/common/ListView'
import { Loading } from '@/components/common/Loading'
import { PageHeader } from '@/components/common/PageHeader'
import { Stat } from '@/components/common/Stat'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { href } from '@/hooks/useRoute'
import { formatNumber } from '@/lib/format'

type Entry = {
  at: string
  method: string
  host: string
  path: string
  status: number
  ms: number
  client: string
  serviceId: string
  service: string
}

const STATUS_FILTERS: Record<string, (entry: Entry) => boolean> = {
  ok: (entry) => entry.status < 400,
  client: (entry) => entry.status >= 400 && entry.status < 500,
  server: (entry) => entry.status >= 500,
}

export function RequestsPage() {
  const [paused, setPaused] = useState(false)
  const { data, error, reload } = useResource<Entry[]>('/requests', paused ? undefined : 5000)
  if (!data) return <Loading error={error} onRetry={reload} />
  const failed = data.filter((entry) => entry.status >= 500).length
  const median = [...data].sort((a, b) => a.ms - b.ms)[Math.floor(data.length / 2)]?.ms ?? 0
  return (
    <>
      <PageHeader title="Requêtes" description="Les 300 dernières requêtes reçues par vos adresses." />
      <div className="grid grid-cols-3 gap-4">
        <Stat label="Requêtes" value={data.length} />
        <Stat label="Erreurs serveur" value={failed} />
        <Stat label="Durée médiane" value={`${formatNumber(median, 0)} ms`} />
      </div>
      <ListView
        items={data}
        itemKey={(entry) => `${entry.at}-${entry.host}-${entry.method}-${entry.path}-${entry.client}-${entry.ms}`}
        search={(entry) => `${entry.path} ${entry.host} ${entry.client} ${entry.status} ${entry.service}`}
        empty={{ icon: ArrowDownUp, title: 'Aucune requête', description: 'Les visites de vos sites apparaissent ici.' }}
        actions={
          <Button variant="outline" onClick={() => setPaused(!paused)}>
            {paused ? <Play /> : <Pause />} {paused ? 'Reprendre' : 'Mettre en pause'}
          </Button>
        }
        filters={[
          {
            label: 'Réponse',
            options: [
              { value: 'ok', label: 'Réussies' },
              { value: 'client', label: 'Erreurs client' },
              { value: 'server', label: 'Erreurs serveur' },
            ],
            match: (entry, value) => STATUS_FILTERS[value]!(entry),
          },
          {
            label: 'Durée',
            options: [{ value: 'slow', label: 'Plus d’une seconde' }],
            match: (entry) => entry.ms > 1000,
          },
          {
            label: 'Adresse',
            options: choicesOf(data, (entry) => entry.host),
            match: (entry, value) => entry.host === value,
          },
        ]}
        columns={[
          {
            header: 'Code',
            sort: byNumber((entry) => entry.status),
            cell: (entry) => (
              <span
                className={
                  entry.status >= 500
                    ? 'text-destructive font-mono font-semibold'
                    : entry.status >= 400
                      ? 'text-warning font-mono font-semibold'
                      : 'font-mono'
                }
              >
                {entry.status}
              </span>
            ),
          },
          { header: 'Méthode', className: 'font-mono text-xs', cell: (entry) => entry.method },
          {
            header: 'Chemin',
            className: 'w-full max-w-0',
            sort: byText((entry) => entry.path),
            cell: (entry) => <span className="block truncate font-mono text-xs">{entry.path}</span>,
          },
          {
            header: 'Adresse',
            sort: byText((entry) => entry.host),
            cell: (entry) => (
              <a href={href('service', entry.serviceId)} className="text-muted-foreground text-xs hover:underline">
                {entry.host}
              </a>
            ),
          },
          { header: 'Visiteur', className: 'text-muted-foreground font-mono text-xs', cell: (entry) => entry.client },
          {
            header: 'Durée',
            className: 'text-right text-xs tabular-nums whitespace-nowrap',
            sort: byNumber((entry) => entry.ms),
            cell: (entry) => `${entry.ms} ms`,
          },
          {
            header: 'Heure',
            className: 'text-muted-foreground text-right text-xs tabular-nums',
            sort: byText((entry) => entry.at),
            cell: (entry) => new Date(entry.at).toLocaleTimeString('fr-FR'),
          },
        ]}
      />
    </>
  )
}
