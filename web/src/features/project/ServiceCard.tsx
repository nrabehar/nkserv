import { Box, Database, ExternalLink, GitBranch, Layers, type LucideIcon } from 'lucide-react'
import type { ServiceCardData, ServiceKind } from '@/api/types'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Card, CardContent } from '@/components/ui/card'
import { href } from '@/hooks/useRoute'
import { formatAgo, formatMb, formatNumber } from '@/lib/format'
import { TRIGGER_LABELS } from '@/lib/labels'

export const KIND_ICONS: Record<ServiceKind, LucideIcon> = { git: GitBranch, image: Box, compose: Layers, database: Database }

const sourceOf = ({ config, kind }: ServiceCardData) => {
  if (kind === 'git') return `${config.url?.replace(/^https?:\/\//, '').replace(/\.git$/, '')} · ${config.branch}`
  if (config.composePath) return `${config.url?.replace(/^https?:\/\//, '').replace(/\.git$/, '')} · ${config.composePath}`
  return config.image ?? ([config.engine, config.version].filter(Boolean).join(' ') || 'Fichier Compose')
}

export function ServiceCard({ service }: { service: ServiceCardData }) {
  const Icon = KIND_ICONS[service.kind]
  const { lastDeployment: last, url, now } = service
  return (
    <Card className="hover:ring-foreground/30 relative min-w-0 transition-shadow">
      <CardContent className="grid grid-cols-1 gap-4">
        <div className="flex items-start gap-3">
          <span className="bg-muted grid size-9 shrink-0 place-items-center rounded-lg">
            <Icon className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="truncate font-medium">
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
        {url ? (
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="relative z-10 flex w-fit max-w-full items-center gap-1.5 text-sm hover:underline"
          >
            <span className="truncate">{url.replace(/^https?:\/\//, '')}</span>
            <ExternalLink className="text-muted-foreground size-3.5 shrink-0" />
          </a>
        ) : (
          <p className="text-muted-foreground text-sm">Pas d'adresse publique</p>
        )}
        <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs">
          <span className="font-mono tabular-nums">
            {formatNumber(now.cpu, 2)} cœur · {formatMb(now.memoryMb)} / {formatMb(service.memoryMb)}
          </span>
          <span>
            {last ? `${TRIGGER_LABELS[last.trigger] ?? last.trigger}, ${formatAgo(last.createdAt)}` : 'Aucun déploiement'}
          </span>
        </div>
        {last?.status === 'failed' && <p className="text-destructive text-xs">Dernier déploiement en échec : {last.error}</p>}
      </CardContent>
    </Card>
  )
}
