import type { AuditEntry, Me } from '@/api/types'
import { AuditList } from '@/components/common/AuditList'
import { PageHeader } from '@/components/common/PageHeader'
import { Panel } from '@/components/common/Panel'
import { useResource } from '@/hooks/useResource'
import { AppearancePanel } from './AppearancePanel.tsx'
import { PasswordPanel } from './PasswordPanel.tsx'
import { TokensPanel } from './TokensPanel.tsx'
import { TwoFactorPanel } from './TwoFactorPanel.tsx'

export function AccountPage({ me, onChange }: { me: Me; onChange: () => void }) {
  const { data: activity } = useResource<AuditEntry[]>('/audit')
  return (
    <>
      <PageHeader title="Compte" description={`${me.email}, offre ${me.plan}`} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <PasswordPanel />
        <div className="grid gap-4">
          <TwoFactorPanel enabled={me.totp} onChange={onChange} />
          <AppearancePanel />
        </div>
      </div>
      <TokensPanel />
      <Panel title="Activité" description="Les dernières actions sur votre compte.">
        <AuditList entries={activity ?? []} />
      </Panel>
    </>
  )
}
