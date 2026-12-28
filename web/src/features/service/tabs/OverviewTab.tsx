import { ArrowRight, Rocket } from 'lucide-react'
import type { ServiceDetail } from '@/api/types'
import { EmptyState } from '@/components/common/EmptyState'
import { Panel } from '@/components/common/Panel'
import { SecretValue } from '@/components/common/SecretValue'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { href } from '@/hooks/useRoute'
import { formatAgo, formatMb, formatNumber } from '@/lib/format'
import { TRIGGER_LABELS } from '@/lib/labels'
import type { TabProps } from '../ServicePage.tsx'

export function OverviewTab({ service }: TabProps) {
  const latest = service.deployments[0]
  const restarts = service.units.reduce((total, unit) => total + unit.restarts, 0)
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel
        title="Consommation en direct"
        description={service.units.length > 1 ? `${service.units.length} conteneurs` : undefined}
      >
        <div className="grid gap-5">
          <Meter
            label="Processeur"
            used={service.now.cpu}
            max={service.cpu}
            text={`${formatNumber(service.now.cpu, 2)} sur ${formatNumber(service.cpu, 2)} cœur`}
          />
          <Meter
            label="Mémoire"
            used={service.now.memoryMb}
            max={service.memoryMb}
            text={`${formatMb(service.now.memoryMb)} sur ${formatMb(service.memoryMb)}`}
          />
          <p className="text-muted-foreground text-xs">Redémarrages depuis le dernier déploiement : {restarts}</p>
        </div>
      </Panel>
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
          <EmptyState icon={Rocket} title="Jamais déployé" description="Utilisez « Déployer » en haut de la page." />
        )}
      </Panel>
      {service.connection && (
        <Panel
          title="Adresse de connexion"
          description="Pour les services du même projet. Elle contient le mot de passe."
          className="lg:col-span-2"
        >
          <SecretValue value={service.connection} label="Adresse de connexion" secret />
        </Panel>
      )}
    </div>
  )
}

function Meter({ label, used, max, text }: { label: string; used: number; max: number; text: string }) {
  return (
    <div className="grid gap-2">
      <div className="flex justify-between text-sm">
        <span>{label}</span>
        <span className="text-muted-foreground font-mono text-xs tabular-nums">{text}</span>
      </div>
      <Progress value={max ? Math.min(100, (used / max) * 100) : 0} aria-label={label} />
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
