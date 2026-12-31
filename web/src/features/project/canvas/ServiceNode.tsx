import { cn } from 'cn'
import {
  Cpu,
  ExternalLink,
  HardDrive,
  KeyRound,
  MemoryStick,
  PanelRight,
  Play,
  Rocket,
  RotateCw,
  ScrollText,
  Square,
  Trash2,
} from 'lucide-react'
import type { ReactNode } from 'react'
import type { Access, ServiceCardData } from '@/api/types'
import { Elapsed } from '@/components/common/Elapsed'
import { ServiceIcon } from '@/components/common/ServiceIcon'
import { StatusBadge } from '@/components/common/StatusBadge'
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from '@/components/ui/context-menu'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { isRunning } from '@/features/service/service-state'
import { LinkMenuItems } from '@/features/service/LinkTargets'
import type { useServiceActions } from '@/features/service/useServiceActions'
import { formatMb, formatShare } from '@/lib/format'
import { HEADER_HEIGHT, NODE_WIDTH, USAGE_HEIGHT, VOLUME_HEIGHT } from './layout.ts'

const COLORS: Record<string, string> = {
  'en marche': 'app-state-running',
  déploiement: 'app-state-deploying',
  'redémarre en boucle': 'app-state-failed',
  'serveur injoignable': 'app-state-failed',
  failed: 'app-state-failed',
}

/** Le nom du service passe avant son état : des mots courts. */
const SHORT: Record<string, string> = {
  'jamais déployé': 'Nouveau',
  'redémarre en boucle': 'En boucle',
  'serveur injoignable': 'Injoignable',
  inconnu: 'Inconnu',
}

type Props = {
  service: ServiceCardData
  access: Access
  selected: boolean
  /** Noms des services utilisés, lus à voix haute : le dessin ne suffit pas. */
  uses: string[]
  actions: Omit<ReturnType<typeof useServiceActions>, 'dialog'>
  onOpen: (tab?: string) => void
}

export function ServiceNode({ service, access, selected, uses, actions, onOpen }: Props) {
  const neverRan = service.state === 'jamais déployé' && service.lastDeployment?.status === 'failed'
  const status = neverRan ? 'failed' : service.state
  const running = isRunning(service)
  const started = service.state === 'déploiement' && service.lastDeployment?.createdAt
  const { volumes, now } = service
  return (
    <ContextMenu>
      <ContextMenuTrigger
        style={{ width: NODE_WIDTH }}
        data-selected={selected}
        data-busy={service.state === 'déploiement'}
        className={cn('app-node relative flex flex-col rounded-xl', COLORS[status] ?? 'app-state-idle')}
      >
        <button
          type="button"
          aria-pressed={selected}
          title={[service.name, service.url, service.lastDeployment?.error].filter(Boolean).join('\n')}
          onClick={() => onOpen()}
          style={{ height: HEADER_HEIGHT }}
          className="focus-visible:ring-ring flex flex-none items-center gap-2.5 rounded-t-xl px-3.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset"
        >
          <ServiceIcon service={service} className="size-5 flex-none stroke-[1.5]" />
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{service.name}</span>
          <StatusBadge status={status} label={started ? <Elapsed since={started} /> : SHORT[status]} className="text-xs" />
          {uses.length > 0 && <span className="sr-only">, utilise {uses.join(', ')}</span>}
        </button>
        <Line height={USAGE_HEIGHT} title="Ouvrir la surveillance" onClick={() => onOpen('surveillance')}>
          <MemoryStick className="size-3.5 flex-none" /> RAM
          <Value>{running ? formatMb(now.memoryMb) : '–'}</Value>
          <span className="flex-1" />
          <Cpu className="size-3.5 flex-none" /> CPU
          <Value>{running ? formatShare(now.cpu, service.cpu) : '–'}</Value>
        </Line>
        {volumes.length > 0 && (
          <Line height={VOLUME_HEIGHT} title={volumes.join('\n')} onClick={() => onOpen('donnees')}>
            <HardDrive className="size-3.5 flex-none" /> {volumes.length > 1 ? `${volumes.length} volumes` : 'Volume'}
          </Line>
        )}
      </ContextMenuTrigger>
      <ContextMenuContent className="w-56">
        <p className="app-label truncate px-1.5 py-1.5">{service.name}</p>
        <DropdownMenuSeparator />
        {access !== 'viewer' && (
          <DropdownMenuItem disabled={!service.configured} onClick={() => void actions.deploy(service)}>
            <Rocket /> Déployer
          </DropdownMenuItem>
        )}
        {access !== 'viewer' && service.currentDeployment && (
          <DropdownMenuItem onClick={() => (running ? actions.restart(service) : actions.start(service))}>
            {running ? <RotateCw /> : <Play />} {running ? 'Redémarrer' : 'Démarrer'}
          </DropdownMenuItem>
        )}
        {access !== 'viewer' && <LinkMenuItems service={service} link={actions.link} />}
        {service.url && (
          <DropdownMenuItem onClick={() => window.open(service.url!, '_blank', 'noreferrer')}>
            <ExternalLink /> Ouvrir le site
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => onOpen('journaux')}>
          <ScrollText /> Journaux
        </DropdownMenuItem>
        {access !== 'viewer' && (
          <DropdownMenuItem onClick={() => onOpen('variables')}>
            <KeyRound /> Variables
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => onOpen('')}>
          <PanelRight /> Ouvrir
        </DropdownMenuItem>
        {access !== 'viewer' && (running || access === 'owner') && <DropdownMenuSeparator />}
        {access !== 'viewer' && running && (
          <DropdownMenuItem variant="destructive" onClick={() => actions.stop(service)}>
            <Square /> Arrêter
          </DropdownMenuItem>
        )}
        {access === 'owner' && (
          <DropdownMenuItem variant="destructive" onClick={() => actions.remove(service)}>
            <Trash2 /> Supprimer
          </DropdownMenuItem>
        )}
      </ContextMenuContent>
    </ContextMenu>
  )
}

type LineProps = { height: number; title: string; onClick: () => void; children: ReactNode }

const Line = ({ height, title, onClick, children }: LineProps) => (
  <button
    type="button"
    title={title}
    onClick={onClick}
    style={{ height }}
    className="text-muted-foreground hover:text-foreground focus-visible:ring-ring flex w-full flex-none items-center gap-1.5 border-t border-(--state)/15 px-3.5 text-left text-xs transition-colors outline-none last:rounded-b-xl hover:bg-(--state)/10 focus-visible:ring-2 focus-visible:ring-inset"
  >
    {children}
  </button>
)

const Value = ({ children }: { children: ReactNode }) => (
  <span className="text-foreground font-medium tabular-nums">{children}</span>
)
