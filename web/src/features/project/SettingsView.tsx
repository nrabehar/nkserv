import { LogOut } from 'lucide-react'
import { api } from '@/api/client'
import { confirm } from '@/components/common/confirm'
import { Panel } from '@/components/common/Panel'
import { Row, SettingList, SettingRow } from '@/components/common/SettingRow'
import { Button } from '@/components/ui/button'
import { navigate } from '@/hooks/useRoute'
import { runAction } from '@/lib/feedback'
import { EnvironmentsPanel } from './EnvironmentsPanel.tsx'
import { DuplicatePanel, GeneralPanel } from './GeneralPanel.tsx'
import { MembersPanel } from './MembersPanel.tsx'
import type { ViewProps } from './ProjectPage.tsx'

export function SettingsView(props: ViewProps) {
  const { project, me, reload } = props
  const leave = async () => {
    const accepted = await confirm({
      title: `Quitter le projet ${project.name} ?`,
      description: 'Vous n’y aurez plus accès.',
      actionLabel: 'Quitter',
      destructive: true,
    })
    if (accepted && (await runAction(() => api.delete(`/projects/${project.id}/members/${me.id}`), 'Projet quitté'))) {
      navigate('projets')
      await reload()
    }
  }
  const remove = async () => {
    const accepted = await confirm({
      title: `Supprimer le projet ${project.name} ?`,
      description: 'Ses environnements et ses variables sont effacés.',
      actionLabel: 'Supprimer',
      destructive: true,
    })
    if (accepted && (await runAction(() => api.delete(`/projects/${project.id}`), 'Projet supprimé'))) {
      navigate('projets')
      await reload()
    }
  }
  if (project.role !== 'owner')
    return (
      <Panel title="Votre accès" description={`Projet de ${project.owner}.`}>
        <Button variant="outline" onClick={leave}>
          <LogOut /> Quitter le projet
        </Button>
      </Panel>
    )
  const count = project.environments.length
  return (
    <div className="grid gap-4">
      <SettingList>
        <SettingRow title="Nom et étiquettes" summary={[project.name, ...project.tags].join(', ')}>
          <GeneralPanel {...props} />
        </SettingRow>
        <SettingRow title="Environnements" summary={`${count} environnement${count > 1 ? 's' : ''}`} action="Gérer">
          <EnvironmentsPanel {...props} />
        </SettingRow>
        <SettingRow title="Membres" summary="Qui d'autre a accès à ce projet" action="Gérer">
          <MembersPanel projectId={project.id} />
        </SettingRow>
        <SettingRow title="Copie du projet" summary="Services et variables, sans les données" action="Dupliquer">
          <DuplicatePanel {...props} />
        </SettingRow>
        <Row
          title="Suppression"
          summary={project.services.length ? 'Supprimez ou déplacez d’abord ses services' : 'Le projet est vide'}
        >
          <Button variant="destructive" size="sm" onClick={remove} disabled={!!project.services.length}>
            Supprimer
          </Button>
        </Row>
      </SettingList>
    </div>
  )
}
