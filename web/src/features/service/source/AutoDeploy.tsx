import type { ServiceDetail } from '@/api/types'
import { SwitchInput } from '@/components/common/Form'
import { Panel } from '@/components/common/Panel'
import { SecretValue } from '@/components/common/SecretValue'
import { runAction } from '@/lib/feedback'
import type { TabProps } from '../ServicePage.tsx'

export function AutoDeploy({ service, save }: { service: ServiceDetail; save: TabProps['save'] }) {
  return (
    <Panel title="Déploiement automatique" description="Un push sur la branche déclenche un déploiement.">
      <div className="grid gap-4">
        <SwitchInput
          label={`Déployer à chaque push sur ${service.config.branch}`}
          checked={service.autoDeploy}
          onCheckedChange={(checked) => void runAction(() => save({ autoDeploy: checked }))}
        />
        {service.hook && (
          <div className="grid gap-2 text-sm">
            <p>Dans GitHub, GitLab ou Gitea, ajoutez ce webhook au format JSON pour l'événement « push ».</p>
            <span className="text-muted-foreground text-xs">Adresse</span>
            <SecretValue value={service.hook.url} label="Adresse du webhook" />
            <span className="text-muted-foreground text-xs">Secret</span>
            <SecretValue value={service.hook.secret} label="Secret du webhook" secret />
          </div>
        )}
      </div>
    </Panel>
  )
}
