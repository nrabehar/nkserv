import { TriangleAlert } from 'lucide-react'
import { api } from '@/api/client'
import type { Project, ServiceDetail } from '@/api/types'
import { Loading } from '@/components/common/Loading'
import { RouteTabs } from '@/components/common/RouteTabs'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { useResource } from '@/hooks/useResource'
import { href } from '@/hooks/useRoute'
import { notify } from '@/lib/feedback'
import { ServiceHeader } from './ServiceHeader.tsx'
import { DataTab } from './tabs/DataTab.tsx'
import { DeploymentsTab } from './tabs/DeploymentsTab.tsx'
import { DomainsTab } from './tabs/DomainsTab.tsx'
import { EnvironmentTab } from './tabs/EnvironmentTab.tsx'
import { LogsTab } from './tabs/LogsTab.tsx'
import { OverviewTab } from './tabs/OverviewTab.tsx'
import { SettingsTab } from './tabs/SettingsTab.tsx'
import { TerminalTab } from './tabs/TerminalTab.tsx'

export type TabProps = {
  service: ServiceDetail
  reload: () => Promise<void>
  save: (changes: object) => Promise<void>
  /** Élément ouvert dans l'onglet, par exemple un déploiement. */
  item?: string
}

const TABS = [
  { slug: '', label: 'Aperçu', Content: OverviewTab },
  { slug: 'deploiements', label: 'Déploiements', Content: DeploymentsTab },
  { slug: 'journaux', label: 'Journaux', Content: LogsTab },
  { slug: 'terminal', label: 'Terminal', Content: TerminalTab },
  { slug: 'variables', label: 'Variables', Content: EnvironmentTab },
  { slug: 'domaines', label: 'Domaines', Content: DomainsTab },
  { slug: 'donnees', label: 'Données', Content: DataTab },
  { slug: 'reglages', label: 'Réglages', Content: SettingsTab },
]

export function ServicePage({ id, tab = '', item }: { id: string; tab?: string; item?: string }) {
  const { data: service, error, reload } = useResource<ServiceDetail>(`/services/${id}`, 3000)
  const { data: projects } = useResource<Project[]>('/projects')
  if (!service) return <Loading error={error} onRetry={reload} />

  const active = TABS.find((entry) => entry.slug === tab) ?? TABS[0]!
  const project = projects?.find((entry) => entry.id === service.projectId)
  const save = async (changes: object) => {
    await api.patch(`/services/${id}`, changes)
    notify('Enregistré. Redéployez pour appliquer.')
    await reload()
  }
  return (
    <>
      <ServiceHeader service={service} projectName={project?.name} reload={reload} />
      {service.units.some((unit) => unit.oomKilled) && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>Mémoire dépassée</AlertTitle>
          <AlertDescription>
            Un conteneur a été arrêté. Augmentez sa mémoire dans <a href={href('service', id, 'reglages')}>les réglages</a>, puis
            redéployez.
          </AlertDescription>
        </Alert>
      )}
      <RouteTabs
        label="Sections du service"
        tabs={TABS.map((entry) => ({ label: entry.label, href: href('service', id, entry.slug), active: entry === active }))}
      />
      <active.Content service={service} reload={reload} save={save} item={item} />
    </>
  )
}
