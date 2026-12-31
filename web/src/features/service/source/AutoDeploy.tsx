import type { ServiceDetail } from '@/api/types'
import { SecretValue } from '@/components/common/SecretValue'
import { SwitchRow } from '@/components/common/SwitchRow'
import { runAction } from '@/lib/feedback'
import type { TabProps } from '../ServicePage.tsx'

export function AutoDeploy({ service, save }: { service: ServiceDetail; save: TabProps['save'] }) {
  return (
    <div className="app-sheet overflow-hidden">
      <SwitchRow
        label="Déploiement automatique"
        description={`À chaque push sur ${service.config.branch}.${service.pushAnnounced ? ' GitHub prévient nkserv, rien à régler.' : ''}`}
        checked={service.autoDeploy}
        onCheckedChange={(checked) => void runAction(() => save({ autoDeploy: checked }))}
      />
      {service.hook && !service.pushAnnounced && (
        <details className="border-t px-4 py-3 text-sm">
          <summary className="text-muted-foreground cursor-pointer text-xs">Webhook à poser à la main</summary>
          <div className="grid gap-2 pt-3">
            <p>
              Inutile pour un dépôt choisi dans un compte connecté. Sinon, ajoutez dans la forge ce webhook JSON pour l'événement
              « push ».
            </p>
            <span className="text-muted-foreground text-xs">Adresse</span>
            <SecretValue value={service.hook.url} label="Adresse du webhook" />
            <span className="text-muted-foreground text-xs">Secret</span>
            <SecretValue value={service.hook.secret} label="Secret du webhook" secret />
          </div>
        </details>
      )}
    </div>
  )
}
