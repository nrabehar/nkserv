import type { ComponentType } from 'react'
import { PageHeader } from '@/components/common/PageHeader'
import { AlertsPanel } from '@/features/account/AlertsPanel'
import { BackupTargetPanel } from '@/features/account/BackupTargetPanel'
import { ForgesPanel } from '@/features/account/ForgesPanel'
import { RegistriesPanel } from '@/features/account/RegistriesPanel'
import { TokensPanel } from '@/features/account/TokensPanel'

const SECTIONS: Record<string, { title: string; description: string; Content: ComponentType }> = {
  depots: { title: 'Git', description: 'Les comptes dont vos dépôts viennent.', Content: ForgesPanel },
  registres: { title: 'Registres', description: 'Pour utiliser des images qui ne sont pas publiques.', Content: RegistriesPanel },
  sauvegardes: {
    title: 'Destinations S3',
    description: 'Une copie des sauvegardes hors du serveur.',
    Content: BackupTargetPanel,
  },
  alertes: { title: 'Notifications', description: 'Où vous prévenir quand une application tombe.', Content: AlertsPanel },
  jetons: { title: "Jetons d'API", description: 'Pour déployer depuis vos scripts.', Content: TokensPanel },
}

/** Une page par connexion à un autre outil ; le menu les liste. */
export function IntegrationsPage({ section = 'depots' }: { section?: string }) {
  const { title, description, Content } = SECTIONS[section] ?? SECTIONS.depots!
  return (
    <>
      <PageHeader title={title} description={description} />
      <Content />
    </>
  )
}
