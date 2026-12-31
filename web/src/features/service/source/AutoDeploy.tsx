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
        {service.pushAnnounced && (
          <p className="text-muted-foreground text-sm">GitHub prévient nkserv : rien d'autre à régler.</p>
        )}
        {service.hook && !service.pushAnnounced && (
          <details className="text-sm">
            <summary className="cursor-pointer">Webhook à poser à la main</summary>
            <div className="grid gap-2 pt-3">
              <p>
                Inutile pour un dépôt choisi dans un compte connecté. Sinon, ajoutez dans la forge ce webhook JSON pour
                l'événement « push ».
              </p>
              <span className="text-muted-foreground text-xs">Adresse</span>
              <SecretValue value={service.hook.url} label="Adresse du webhook" />
              <span className="text-muted-foreground text-xs">Secret</span>
              <SecretValue value={service.hook.secret} label="Secret du webhook" secret />
            </div>
          </details>
        )}
      </div>
    </Panel>
  )
}
