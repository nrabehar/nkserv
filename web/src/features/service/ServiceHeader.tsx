import { cn } from 'cn'
import {
  CopyPlus,
  ExternalLink,
  FolderInput,
  Link2,
  MoreVertical,
  Play,
  Rocket,
  RotateCw,
  Square,
  SquareTerminal,
  Trash2,
  X,
} from 'lucide-react'
import type { ServiceDetail } from '@/api/types'
import { ServiceIcon } from '@/components/common/ServiceIcon'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { href, navigate } from '@/hooks/useRoute'
import { runAction } from '@/lib/feedback'
import { KIND_LABELS } from '@/lib/labels'
import { LinkMenuItems } from './LinkTargets.tsx'
import { isRunning, mainDomain } from './service-state.ts'
import { useServiceActions } from './useServiceActions.tsx'

type Props = { service: ServiceDetail; reload: () => Promise<void> }

const copyLink = () => runAction(() => navigator.clipboard.writeText(window.location.href), 'Lien copié')

export function ServiceHeader({ service, reload }: Props) {
  const { dialog, ...actions } = useServiceActions(reload)
  const domain = mainDomain(service)
  const running = isRunning(service)
  const deploy = async () => {
    const deployment = await actions.deploy(service)
    if (deployment) navigate('service', service.id, 'deploiements', deployment)
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="border-border bg-muted text-muted-foreground flex size-9 flex-none items-center justify-center rounded-lg border">
        <ServiceIcon service={service} className="size-5 stroke-[1.5]" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2">
          <h1 title={service.name} className="truncate text-base font-semibold tracking-[-0.01em]">
            {service.name}
          </h1>
          <StatusBadge status={service.state} className="text-xs" />
        </div>
        <div className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs">
          <span className={cn('flex-none', domain && '@max-md:hidden')}>{KIND_LABELS[service.kind]}</span>
          {domain && (
            <>
              <span aria-hidden className="@max-md:hidden">
                ·
              </span>
              <a
                href={domain.url}
                target="_blank"
                rel="noreferrer"
                className="hover:text-foreground flex min-w-0 items-center gap-1 hover:underline"
              >
                <span className="truncate">{domain.hostname}</span>
                <ExternalLink className="size-3 flex-none" />
              </a>
            </>
          )}
        </div>
      </div>
      <div className="flex flex-none items-center gap-1.5">
        {service.access !== 'viewer' && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Terminal"
            title="Terminal"
            nativeButton={false}
            render={<a href={href('service', service.id, 'terminal')} />}
          >
            <SquareTerminal />
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="icon-sm" aria-label="Autres actions" />}>
            <MoreVertical />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            {service.access !== 'viewer' && service.currentDeployment && (
              <>
                {running && (
                  <DropdownMenuItem onClick={() => actions.restart(service)}>
                    <RotateCw /> Redémarrer
                  </DropdownMenuItem>
                )}
                {running ? (
                  <DropdownMenuItem variant="destructive" onClick={() => actions.stop(service)}>
                    <Square /> Arrêter
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onClick={() => actions.start(service)}>
                    <Play /> Démarrer
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
              </>
            )}
            {service.access !== 'viewer' && <LinkMenuItems service={service} link={actions.link} />}
            {service.access === 'owner' && (
              <>
                <DropdownMenuItem onClick={() => actions.duplicate(service)}>
                  <CopyPlus /> Dupliquer…
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => actions.move(service)}>
                  <FolderInput /> Changer d’environnement…
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={() => actions.remove(service)}>
                  <Trash2 /> Supprimer
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {service.access !== 'viewer' && (
          <Button
            size="sm"
            className="font-semibold @md:px-4"
            onClick={deploy}
            disabled={!service.configured}
            title={service.configured ? undefined : "Enregistrez d'abord la source"}
          >
            <Rocket /> <span className="@max-md:sr-only">Déployer</span>
          </Button>
        )}
        <span aria-hidden className="bg-border mx-0.5 h-5 w-px @max-md:hidden" />
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Copier le lien"
          title="Copier le lien"
          className="@max-md:hidden"
          onClick={() => void copyLink()}
        >
          <Link2 />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Fermer le service"
          nativeButton={false}
          render={<a href={href('projet', service.projectId, service.environmentId)} />}
        >
          <X />
        </Button>
      </div>
      {dialog}
    </div>
  )
}
