import type { AdminOverview } from '@/api/types'
import { AuditList } from '@/components/common/AuditList'
import { Loading } from '@/components/common/Loading'
import { PageHeader } from '@/components/common/PageHeader'
import { SectionSwitch } from '@/components/layout/SectionSwitch'
import { useResource } from '@/hooks/useResource'
import { ADMIN_SECTIONS } from './sections.ts'
import { AddressTab } from './tabs/AddressTab.tsx'
import { PaymentsTab } from './tabs/PaymentsTab.tsx'
import { PlansTab } from './tabs/PlansTab.tsx'
import { ServersTab } from './tabs/ServersTab.tsx'
import { UpdatesTab } from './tabs/UpdatesTab.tsx'
import { UsersTab } from './tabs/UsersTab.tsx'

export function AdminPage({ tab = '' }: { tab?: string }) {
  const { data, error, reload } = useResource<AdminOverview>('/admin', 8000)
  if (!data) return <Loading error={error} onRetry={reload} />
  const section = ADMIN_SECTIONS.find((entry) => entry.slug === tab) ?? ADMIN_SECTIONS[0]!
  return (
    <>
      <PageHeader title={section.label} />
      <SectionSwitch label={section.label} icon={section.icon} />
      {tab === '' && <UsersTab users={data.users} plans={data.plans} reload={reload} />}
      {tab === 'offres' && <PlansTab plans={data.plans} reload={reload} />}
      {tab === 'serveurs' && <ServersTab servers={data.servers} reload={reload} />}
      {tab === 'domaine' && <AddressTab />}
      {tab === 'paiements' && <PaymentsTab />}
      {tab === 'mises-a-jour' && <UpdatesTab />}
      {tab === 'journal' && <AuditList entries={data.audit} />}
    </>
  )
}
