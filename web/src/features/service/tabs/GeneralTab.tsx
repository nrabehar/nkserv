import { ArrowRight, Rocket } from 'lucide-react'
import type { ServiceDetail } from '@/api/types'
import { EmptyState } from '@/components/common/EmptyState'
import { Panel } from '@/components/common/Panel'
import { SecretValue } from '@/components/common/SecretValue'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { href } from '@/hooks/useRoute'
import { formatAgo } from '@/lib/format'
import { TRIGGER_LABELS } from '@/lib/labels'
import { AppSource } from '../source/AppSource.tsx'
import { AutoDeploy } from '../source/AutoDeploy.tsx'
import { ComposeFile } from '../source/ComposeFile.tsx'
import type { TabProps } from '../ServicePage.tsx'
import { AddressPanel } from './AddressPanel.tsx'

/** La source, l'adresse et le dernier déploiement : ce qu'il faut pour mettre en ligne. */
export function GeneralTab({ service, reload, save }: TabProps) {
  const latest = service.deployments[0]
  const source = service.access === 'owner' && service.kind !== 'database'
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {source && (
        <div className="grid gap-4">
          {service.kind === 'compose' ? (
            <ComposeFile service={service} save={save} reload={reload} />
          ) : (
            <AppSource service={service} save={save} />
          )}
        </div>
      )}
      <div className="grid gap-4">
        {service.kind !== 'database' && service.configured && <AddressPanel service={service} reload={reload} />}
        {source && service.config.url && <AutoDeploy service={service} save={save} />}
        <Panel
          title="Dernier déploiement"
          action={
            latest && (
              <Button
                variant="ghost"
                size="sm"
                render={<a href={href('service', service.id, 'deploiements')} />}
                nativeButton={false}
              >
                Tout voir <ArrowRight />
              </Button>
            )
          }
        >
          {latest ? (
            <LatestDeployment service={service} />
          ) : (
            <EmptyState
              icon={Rocket}
              title="Jamais déployé"
              description={service.configured ? 'Utilisez « Déployer » en haut de la page.' : "Enregistrez d'abord la source."}
            />
          )}
        </Panel>
        {service.connection && (
          <Panel title="Adresse de connexion" description="Pour les services du même projet. Elle contient le mot de passe.">
            <SecretValue value={service.connection} label="Adresse de connexion" secret />
          </Panel>
        )}
      </div>
    </div>
  )
}

function LatestDeployment({ service }: { service: ServiceDetail }) {
  const latest = service.deployments[0]!
  return (
    <a href={href('service', service.id, 'deploiements', latest.id)} className="hover:bg-muted/60 -m-2 grid gap-2 rounded-lg p-2">
      <StatusBadge status={latest.status} />
      <p className="font-mono text-xs break-all">{(latest.ref ?? latest.image).slice(0, 48)}</p>
      <p className="text-muted-foreground text-xs">
        {TRIGGER_LABELS[latest.trigger] ?? latest.trigger}, {formatAgo(latest.createdAt)}
      </p>
      {latest.error && <p className="text-destructive text-sm">{latest.error}</p>}
    </a>
  )
}
