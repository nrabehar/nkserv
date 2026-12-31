import { TriangleAlert } from 'lucide-react'
import { type ComponentType, lazy, Suspense } from 'react'
import { api } from '@/api/client'
import type { ServiceDetail } from '@/api/types'
import { Loading } from '@/components/common/Loading'
import { SectionSwitch } from '@/components/layout/SectionSwitch'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { useResource } from '@/hooks/useResource'
import { href, navigate } from '@/hooks/useRoute'
import { notify } from '@/lib/feedback'
import { allows, SERVICE_SECTIONS } from './sections.ts'
import { ServiceHeader } from './ServiceHeader.tsx'
import { DataTab } from './tabs/DataTab.tsx'
import { DeploymentsTab } from './tabs/DeploymentsTab.tsx'
import { DomainsTab } from './tabs/DomainsTab.tsx'
import { EnvironmentTab } from './tabs/EnvironmentTab.tsx'
import { FilesTab } from './tabs/FilesTab.tsx'
import { LogsTab } from './tabs/LogsTab.tsx'
import { GeneralTab } from './tabs/GeneralTab.tsx'
import { SettingsTab } from './tabs/SettingsTab.tsx'
import { TasksTab } from './tabs/TasksTab.tsx'

// Les graphiques et le terminal pèsent plus que tout le reste de la page.
const MonitorTab = lazy(() => import('./tabs/MonitorTab.tsx').then((m) => ({ default: m.MonitorTab })))
const TerminalTab = lazy(() => import('./tabs/TerminalTab.tsx').then((m) => ({ default: m.TerminalTab })))

export type TabProps = {
  service: ServiceDetail
  reload: () => Promise<void>
  /** `deploy` : déploie aussitôt et ouvre le déploiement. */
  save: (changes: object, deploy?: boolean) => Promise<void>
  /** Élément ouvert dans l'onglet, par exemple un déploiement. */
  item?: string
}

const CONTENT: Record<string, ComponentType<TabProps>> = {
  '': GeneralTab,
  surveillance: MonitorTab,
  deploiements: DeploymentsTab,
  journaux: LogsTab,
  terminal: TerminalTab,
  taches: TasksTab,
  variables: EnvironmentTab,
  fichiers: FilesTab,
  domaines: DomainsTab,
  donnees: DataTab,
  reglages: SettingsTab,
}

export function ServicePage({ id, tab = '', item }: { id: string; tab?: string; item?: string }) {
  const { data: service, error, reload } = useResource<ServiceDetail>(`/services/${id}`, 3000)
  if (!service) return <Loading error={error} onRetry={reload} />

  const sections = SERVICE_SECTIONS.flatMap((group) => group.sections).filter((section) => allows(service, section))
  const active = sections.find((section) => section.slug === tab) ?? sections[0]!
  const Content = CONTENT[active.slug]!
  const save = async (changes: object, deploy = false) => {
    await api.patch(`/services/${id}`, changes)
    if (deploy) {
      const deployment = await api.post<{ id: string }>(`/services/${id}/deploy`, {})
      notify('Déploiement lancé')
      navigate('service', id, 'deploiements', deployment.id)
      return reload()
    }
    notify('Enregistré. Déployez pour appliquer.')
    await reload()
  }
  return (
    <>
      <ServiceHeader service={service} reload={reload} />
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
      <SectionSwitch label={active.label} icon={active.icon} />
      {active.slug && <h2 className="hidden text-lg font-semibold tracking-tight md:block">{active.label}</h2>}
      <Suspense fallback={<Loading />}>
        <Content service={service} reload={reload} save={save} item={item} />
      </Suspense>
    </>
  )
}
