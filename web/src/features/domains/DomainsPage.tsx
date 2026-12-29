import { ExternalLink, Globe } from 'lucide-react'
import { CopyButton } from '@/components/common/CopyButton'
import { byText, choicesOf, ListView } from '@/components/common/ListView'
import { Loading } from '@/components/common/Loading'
import { PageHeader } from '@/components/common/PageHeader'
import { StatusBadge } from '@/components/common/StatusBadge'
import { useResource } from '@/hooks/useResource'
import { href } from '@/hooks/useRoute'

type Entry = {
  id: string
  hostname: string
  url: string
  platform: boolean
  verified: boolean
  main: boolean
  maintenance: boolean
  serviceId: string
  service: string
  project: string
}

export function DomainsPage() {
  const { data, error, reload } = useResource<Entry[]>('/domains', 8000)
  if (!data) return <Loading error={error} onRetry={reload} />
  return (
    <>
      <PageHeader title="Domaines" />
      <ListView
        items={data}
        itemKey={(domain) => domain.id}
        search={(domain) => `${domain.hostname} ${domain.service} ${domain.project}`}
        empty={{ icon: Globe, title: 'Aucune adresse', description: 'Un service web en reçoit une à sa création.' }}
        filters={[
          {
            label: 'Vérification',
            options: [
              { value: 'oui', label: 'Vérifiés' },
              { value: 'non', label: 'À vérifier' },
            ],
            match: (domain, value) => domain.verified === (value === 'oui'),
          },
          {
            label: 'Origine',
            options: [
              { value: 'own', label: 'À vous' },
              { value: 'platform', label: 'Fournis par nkserv' },
            ],
            match: (domain, value) => domain.platform === (value === 'platform'),
          },
          {
            label: 'Projet',
            options: choicesOf(data, (domain) => domain.project),
            match: (domain, value) => domain.project === value,
          },
        ]}
        columns={[
          {
            header: 'Adresse',
            sort: byText((domain) => domain.hostname),
            cell: (domain) => (
              <span className="flex items-center gap-1">
                <a href={domain.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                  {domain.hostname}
                </a>
                <ExternalLink className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
                <CopyButton value={domain.url} />
              </span>
            ),
          },
          {
            header: 'État',
            cell: (domain) => <StatusBadge status={domain.verified ? 'verified' : 'unverified'} />,
          },
          {
            header: 'Détails',
            className: 'text-muted-foreground text-xs',
            cell: (domain) =>
              [domain.platform && 'fourni par nkserv', domain.main && 'principale', domain.maintenance && 'en maintenance']
                .filter(Boolean)
                .join(', '),
          },
          {
            header: 'Service',
            sort: byText((domain) => domain.service),
            cell: (domain) => (
              <a href={href('service', domain.serviceId, 'domaines')} className="hover:underline">
                {domain.service} <span className="text-muted-foreground">{domain.project}</span>
              </a>
            ),
          },
        ]}
      />
    </>
  )
}
