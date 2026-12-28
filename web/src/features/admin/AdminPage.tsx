import type { AdminOverview } from '@/api/types'
import { AuditList } from '@/components/common/AuditList'
import { Loading } from '@/components/common/Loading'
import { PageHeader } from '@/components/common/PageHeader'
import { Panel } from '@/components/common/Panel'
import { RouteTabs } from '@/components/common/RouteTabs'
import { useResource } from '@/hooks/useResource'
import { href } from '@/hooks/useRoute'
import { PlansTab } from './tabs/PlansTab.tsx'
import { PricesTab } from './tabs/PricesTab.tsx'
import { ServersTab } from './tabs/ServersTab.tsx'
import { UsersTab } from './tabs/UsersTab.tsx'

const TABS = [
  { slug: '', label: 'Utilisateurs' },
  { slug: 'offres', label: 'Offres' },
  { slug: 'serveurs', label: 'Serveurs' },
  { slug: 'prix', label: 'Prix' },
  { slug: 'journal', label: 'Journal' },
]

export function AdminPage({ tab = '' }: { tab?: string }) {
  const { data, error, reload } = useResource<AdminOverview>('/admin', 8000)
  if (!data) return <Loading error={error} onRetry={reload} />
  return (
    <>
      <PageHeader title="Administration" />
      <RouteTabs
        label="Sections d'administration"
        tabs={TABS.map(({ slug, label }) => ({ label, href: href('admin', slug), active: slug === tab }))}
      />
      {tab === '' && <UsersTab users={data.users} plans={data.plans} reload={reload} />}
      {tab === 'offres' && <PlansTab plans={data.plans} reload={reload} />}
      {tab === 'serveurs' && <ServersTab servers={data.servers} reload={reload} />}
      {tab === 'prix' && <PricesTab prices={data.prices} reload={reload} />}
      {tab === 'journal' && (
        <Panel title="Journal d'audit">
          <AuditList entries={data.audit} />
        </Panel>
      )}
    </>
  )
}
