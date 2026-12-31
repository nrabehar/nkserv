import { CircleAlert, LoaderCircle } from 'lucide-react'
import type { Deployment, ServiceDetail } from '@/api/types'
import { Elapsed } from '@/components/common/Elapsed'
import { Button } from '@/components/ui/button'
import { useLogStream } from '@/hooks/useLogStream'
import { href } from '@/hooks/useRoute'
import { PENDING_STATUSES } from '@/lib/labels'

/** Le dernier déploiement, tant qu'il court ou s'il a échoué : on sait où il en est sans ouvrir d'onglet. */
export function DeploymentNotice({ service }: { service: ServiceDetail }) {
  const [last] = service.deployments
  if (!last) return null
  const pending = PENDING_STATUSES.includes(last.status)
  if (!pending && last.status !== 'failed') return null
  return (
    <div role="status" className="flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-sm">
      {pending ? (
        <LoaderCircle aria-hidden className="text-warning size-4 flex-none animate-spin" />
      ) : (
        <CircleAlert aria-hidden className="text-destructive size-4 flex-none" />
      )}
      <div className="min-w-0 flex-1">
        <p className="font-medium">
          {pending ? (
            <>
              Mise en ligne · <Elapsed since={last.createdAt} />
            </>
          ) : (
            'Le dernier déploiement a échoué'
          )}
        </p>
        {pending ? <LastLine key={last.id} deployment={last} /> : <p className="text-muted-foreground text-xs">{last.error}</p>}
      </div>
      <Button
        variant="outline"
        size="sm"
        nativeButton={false}
        render={<a href={href('service', service.id, 'deploiements', last.id)} />}
      >
        Journal
      </Button>
    </div>
  )
}

function LastLine({ deployment }: { deployment: Deployment }) {
  const { lines } = useLogStream(`/deployments/${deployment.id}/logs`)
  return (
    <p className="text-muted-foreground truncate text-xs">
      {lines.at(-1)?.replace('[nkserv] ', '') ?? 'En attente de son tour…'}
    </p>
  )
}
