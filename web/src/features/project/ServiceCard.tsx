import { AppWindow, Box, Database, Globe, Layers, type LucideIcon } from 'lucide-react'
import type { ServiceCardData, ServiceKind } from '@/api/types'
import { StatusBadge } from '@/components/common/StatusBadge'
import { href } from '@/hooks/useRoute'
import { formatAgo, formatMb, formatNumber } from '@/lib/format'
import { KIND_LABELS, TRIGGER_LABELS } from '@/lib/labels'

export const KIND_ICONS: Record<ServiceKind, LucideIcon> = { git: AppWindow, image: Box, compose: Layers, database: Database }

const short = (url?: string) => url?.replace(/^https?:\/\/[^/]+\//, '').replace(/\.git$/, '')
const sourceOf = ({ config, kind }: ServiceCardData) => {
  if (!config.url || !['git', 'compose'].includes(kind))
    return config.image ?? ([config.engine, config.version].filter(Boolean).join(' ') || KIND_LABELS[kind])
  return `${short(config.url)} · ${config.composePath ?? config.branch}`
}

export function ServiceCard({ service }: { service: ServiceCardData }) {
  const Icon = KIND_ICONS[service.kind]
  const { lastDeployment: last, url, now } = service
  return (
    <article className="app-sheet relative flex min-h-[140px] min-w-0 flex-col gap-3 p-5 transition-colors hover:bg-(--card-hover)">
      <div className="flex items-center gap-2.5">
        <Icon className="text-muted-foreground size-5.5 flex-none stroke-[1.5]" />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold">
            {/* Le lien couvre toute la carte. */}
            <a href={href('service', service.id)} className="after:absolute after:inset-0">
              {service.name}
            </a>
          </h3>
          <p className="text-muted-foreground truncate text-xs" title={sourceOf(service)}>
            {sourceOf(service)}
          </p>
        </div>
        <StatusBadge status={service.state} className="text-xs" />
      </div>
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="text-muted-foreground relative z-10 flex w-fit max-w-full items-center gap-1.5 text-xs hover:underline"
        >
          <Globe className="size-3 flex-none" />
          <span className="truncate">{url.replace(/^https?:\/\//, '')}</span>
        </a>
      )}
      {last?.status === 'failed' && <p className="text-destructive text-xs">Dernier déploiement en échec : {last.error}</p>}
      <div className="text-muted-foreground mt-auto flex flex-wrap items-center justify-between gap-2 text-xs">
        <span>
          {formatNumber(now.cpu, 2)} cœur · {formatMb(now.memoryMb)}
        </span>
        <span>{last ? `${TRIGGER_LABELS[last.trigger] ?? last.trigger}, ${formatAgo(last.createdAt)}` : 'Jamais déployé'}</span>
      </div>
    </article>
  )
}
