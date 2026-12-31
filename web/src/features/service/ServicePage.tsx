import { TriangleAlert } from 'lucide-react'
import { type ComponentType, lazy, Suspense } from 'react'
import { api } from '@/api/client'
import type { ServiceDetail } from '@/api/types'
import { Loading } from '@/components/common/Loading'
import { TabBar } from '@/components/common/Tabs'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { useResource } from '@/hooks/useResource'
import { href, navigate } from '@/hooks/useRoute'
import { notify } from '@/lib/feedback'
import { allows, SETTINGS, TABS } from './sections.ts'
import { DeploymentNotice } from './DeploymentNotice.tsx'
import { ServiceHeader } from './ServiceHeader.tsx'
import { DeploymentsTab } from './tabs/DeploymentsTab.tsx'
import { EnvironmentTab } from './tabs/EnvironmentTab.tsx'
import { LogsTab } from './tabs/LogsTab.tsx'
import { GeneralTab } from './tabs/GeneralTab.tsx'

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
  surveillance: MonitorTab,
  deploiements: DeploymentsTab,
  journaux: LogsTab,
  terminal: TerminalTab,
  variables: EnvironmentTab,
}

export function ServicePage({ id, tab = '', item }: { id: string; tab?: string; item?: string }) {
  const { data: service, error, reload } = useResource<ServiceDetail>(`/services/${id}`, 3000)
  if (!service) return <Loading error={error} onRetry={reload} />

  const tabs = TABS.filter((section) => allows(service, section))
  // L'adresse d'un réglage ouvre « Général » au bon endroit.
  const target = SETTINGS.find((section) => section.slug === tab)?.slug
  const active = tabs.find((section) => section.slug === tab)?.slug ?? ''
  const Content = CONTENT[active]
  const save = async (changes: object, deploy = false) => {
    // Première source : la plateforme donne aussi une adresse.
    await api.patch(`/services/${id}`, service.configured ? changes : { ...changes, address: true })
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
    <div className="@container flex min-h-0 flex-1 flex-col">
      <div className="flex flex-none flex-col gap-3 px-4 pt-4 sm:px-[22px] sm:pt-5">
        <ServiceHeader service={service} reload={reload} />
        <DeploymentNotice service={service} />
        {service.units.some((unit) => unit.oomKilled) && (
          <Alert variant="destructive">
            <TriangleAlert />
            <AlertTitle>Mémoire dépassée</AlertTitle>
            <AlertDescription>
              Un conteneur a été arrêté. Augmentez sa mémoire dans <a href={href('service', id, 'reglages')}>ses ressources</a>,
              puis redéployez.
            </AlertDescription>
          </Alert>
        )}
        <TabBar
          label="Service"
          active={active}
          tabs={tabs
            .filter(({ button }) => !button)
            .map(({ slug, label }) => ({ key: slug, label, href: href('service', id, slug) }))}
        />
      </div>
      <div key={active} className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-[22px]">
        <div className="flex min-h-full flex-col gap-4">
          <Suspense fallback={<Loading />}>
            {Content ? (
              <Content service={service} reload={reload} save={save} item={item} />
            ) : (
              <GeneralTab service={service} reload={reload} save={save} item={item} target={target} />
            )}
          </Suspense>
        </div>
      </div>
    </div>
  )
}
