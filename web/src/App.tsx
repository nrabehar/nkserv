import { lazy, Suspense } from 'react'
import type { Me } from '@/api/types'
import { ConfirmDialog } from '@/components/common/confirm'
import { Loading } from '@/components/common/Loading'
import { AppShell } from '@/components/layout/AppShell'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { LoginPage } from '@/features/auth/LoginPage'
import { OverviewPage } from '@/features/overview/OverviewPage'
import { useRoute } from '@/hooks/useRoute'
import { useSession } from '@/hooks/useSession'

// Chargées à la demande : le terminal et les graphiques pèsent l'essentiel de l'interface.
const ServicePage = lazy(() => import('@/features/service/ServicePage').then((m) => ({ default: m.ServicePage })))
const NewServicePage = lazy(() => import('@/features/new-service/NewServicePage').then((m) => ({ default: m.NewServicePage })))
const BillingPage = lazy(() => import('@/features/billing/BillingPage').then((m) => ({ default: m.BillingPage })))
const AccountPage = lazy(() => import('@/features/account/AccountPage').then((m) => ({ default: m.AccountPage })))
const AdminPage = lazy(() => import('@/features/admin/AdminPage').then((m) => ({ default: m.AdminPage })))

export function App() {
  const { me, error, refresh, signOut } = useSession()
  const { page } = useRoute()
  return (
    <TooltipProvider>
      {me === undefined && (
        <div className="mx-auto max-w-3xl p-8">
          <Loading error={error} onRetry={refresh} />
        </div>
      )}
      {me === null && <LoginPage onLogin={refresh} />}
      {me && (
        <AppShell me={me} page={page} onChange={refresh} onLogout={signOut}>
          <Suspense fallback={<Loading />}>
            <Page me={me} onChange={refresh} />
          </Suspense>
        </AppShell>
      )}
      <ConfirmDialog />
      <Toaster position="bottom-right" />
    </TooltipProvider>
  )
}

function Page({ me, onChange }: { me: Me; onChange: () => void }) {
  const { page, params } = useRoute()
  const [first, second, third] = params
  if (page === 'service' && first) return <ServicePage key={first} id={first} tab={second} item={third} />
  if (page === 'nouveau') return <NewServicePage me={me} projectId={first} />
  if (page === 'facturation') return <BillingPage me={me} />
  if (page === 'compte') return <AccountPage me={me} onChange={onChange} />
  if (page === 'admin' && me.role === 'admin') return <AdminPage tab={first} />
  return <OverviewPage me={me} />
}
