import { lazy, Suspense } from 'react'
import type { Me } from '@/api/types'
import { ConfirmDialog } from '@/components/common/confirm'
import { CreateServiceDialog } from '@/features/new-service/CreateServiceDialog'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { Loading } from '@/components/common/Loading'
import { AppShell } from '@/components/layout/AppShell'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { SignedOut } from '@/features/auth/SignedOut'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { HomePage } from '@/features/home/HomePage'
import { ProjectsPage } from '@/features/projects/ProjectsPage'
import { useGithubOutcome } from '@/features/account/GithubConnect'
import { useRoute } from '@/hooks/useRoute'
import { useSession } from '@/hooks/useSession'

// Chargées à la demande : le terminal et les graphiques pèsent l'essentiel de l'interface.
const ServicePage = lazy(() => import('@/features/service/ServicePage').then((m) => ({ default: m.ServicePage })))
const ProjectPage = lazy(() => import('@/features/project/ProjectPage').then((m) => ({ default: m.ProjectPage })))
const SubscriptionPage = lazy(() =>
  import('@/features/subscription/SubscriptionPage').then((m) => ({ default: m.SubscriptionPage })),
)
const ContainersPage = lazy(() => import('@/features/containers/ContainersPage').then((m) => ({ default: m.ContainersPage })))
const RequestsPage = lazy(() => import('@/features/requests/RequestsPage').then((m) => ({ default: m.RequestsPage })))
const SchedulesPage = lazy(() => import('@/features/schedules/SchedulesPage').then((m) => ({ default: m.SchedulesPage })))
const AccountPage = lazy(() => import('@/features/account/AccountPage').then((m) => ({ default: m.AccountPage })))
const CataloguePage = lazy(() => import('@/features/catalogue/CataloguePage').then((m) => ({ default: m.CataloguePage })))
const DeploymentsPage = lazy(() => import('@/features/deployments/DeploymentsPage').then((m) => ({ default: m.DeploymentsPage })))
const ServicesPage = lazy(() => import('@/features/services/ServicesPage').then((m) => ({ default: m.ServicesPage })))
const DomainsPage = lazy(() => import('@/features/domains/DomainsPage').then((m) => ({ default: m.DomainsPage })))
const IntegrationsPage = lazy(() =>
  import('@/features/integrations/IntegrationsPage').then((m) => ({ default: m.IntegrationsPage })),
)
const MonitoringPage = lazy(() => import('@/features/monitoring/MonitoringPage').then((m) => ({ default: m.MonitoringPage })))
const AdminPage = lazy(() => import('@/features/admin/AdminPage').then((m) => ({ default: m.AdminPage })))

export function App() {
  const { me, error, refresh, signOut } = useSession()
  const { page } = useRoute()
  useGithubOutcome()
  const reset = page.startsWith('mot-de-passe?jeton=') ? page.split('=')[1] : undefined
  return (
    <TooltipProvider>
      {reset && <ResetPasswordPage token={reset} onDone={refresh} />}
      {!reset && me === undefined && (
        <div className="mx-auto max-w-3xl p-8">
          <Loading error={error} onRetry={refresh} />
        </div>
      )}
      {!reset && me === null && <SignedOut onDone={refresh} />}
      {!reset && me && (
        <AppShell me={me} onChange={refresh} onLogout={signOut}>
          <ErrorBoundary>
            <Suspense fallback={<Loading />}>
              <Page me={me} onChange={refresh} />
            </Suspense>
          </ErrorBoundary>
        </AppShell>
      )}
      <ConfirmDialog />
      <CreateServiceDialog />
      <Toaster position="bottom-right" />
    </TooltipProvider>
  )
}

function Page({ me, onChange }: { me: Me; onChange: () => void }) {
  const { page, params } = useRoute()
  const [first, second, third] = params
  if (page === 'service' && first) return <ServicePage key={first} id={first} tab={second} item={third} />
  if (page === 'services') return <ServicesPage />
  if (page === 'deploiements') return <DeploymentsPage />
  if (page === 'surveillance') return <MonitoringPage me={me} />
  if (page === 'conteneurs') return <ContainersPage me={me} />
  if (page === 'requetes') return <RequestsPage />
  if (page === 'planifications') return <SchedulesPage />
  if (page === 'domaines') return <DomainsPage />
  if (page === 'catalogue') return <CataloguePage />
  if (page === 'integrations') return <IntegrationsPage section={params[0]} />
  if (page === 'abonnement') return <SubscriptionPage me={me} />
  if (page === 'projet' && first) return <ProjectPage key={first} me={me} id={first} environmentId={second} section={third} />
  if (page === 'compte') return <AccountPage me={me} onChange={onChange} />
  if (page === 'admin' && me.role === 'admin') return <AdminPage tab={first} />
  if (page === 'projets') return <ProjectsPage />
  return <HomePage me={me} />
}
