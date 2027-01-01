import type { AuditEntry, Me } from '@/api/types'
import { AuditList } from '@/components/common/AuditList'
import { PageHeader } from '@/components/common/PageHeader'
import { Row, SettingList, SettingRow } from '@/components/common/SettingRow'
import { useResource } from '@/hooks/useResource'
import { AppearancePanel } from './AppearancePanel.tsx'
import { PasswordPanel } from './PasswordPanel.tsx'
import { SessionsPanel } from './SessionsPanel.tsx'
import { TwoFactorPanel } from './TwoFactorPanel.tsx'

export function AccountPage({ me, onChange }: { me: Me; onChange: () => void }) {
  const { data: activity } = useResource<AuditEntry[]>('/audit')
  return (
    <>
      <PageHeader title="Compte" description={`${me.email}, offre ${me.plan}`} />
      <SettingList>
        {!me.actor && <AccessRows me={me} onChange={onChange} />}
        <SettingRow title="Activité" summary="Les dernières actions sur votre compte" action="Voir">
          <AuditList compact entries={activity ?? []} />
        </SettingRow>
        <Row title="Apparence">
          <AppearancePanel />
        </Row>
      </SettingList>
    </>
  )
}

/** L'accès de la personne : un administrateur qui gère son compte n'y touche pas. */
function AccessRows({ me, onChange }: { me: Me; onChange: () => void }) {
  const { data: sessions } = useResource<unknown[]>('/sessions')
  return (
    <>
      <SettingRow title="Mot de passe" summary="Le changer ferme vos autres sessions">
        <PasswordPanel />
      </SettingRow>
      <SettingRow title="Double authentification" summary={me.totp ? 'Activée' : 'Désactivée'}>
        <TwoFactorPanel enabled={me.totp} onChange={onChange} />
      </SettingRow>
      <SettingRow
        title="Appareils connectés"
        summary={
          sessions && `${sessions.length} session${sessions.length > 1 ? 's' : ''} ouverte${sessions.length > 1 ? 's' : ''}`
        }
        action="Voir"
      >
        <SessionsPanel />
      </SettingRow>
    </>
  )
}
