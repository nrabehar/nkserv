import { Pencil } from 'lucide-react'
import type { ServiceDetail } from '@/api/types'
import { ServiceIcon } from '@/components/common/ServiceIcon'
import { Button } from '@/components/ui/button'
import { bare } from './origins.ts'
import { PROVIDERS } from './OriginTabs.tsx'

/** La source en une ligne ; le formulaire ne s'ouvre que pour en changer. */
export function SourceSummary({ service, origin, onChange }: { service: ServiceDetail; origin: string; onChange: () => void }) {
  const { config, kind } = service
  const image = kind === 'image'
  const path = config.url && URL.canParse(config.url) ? new URL(config.url).pathname.slice(1) : ''
  const repository = origin === 'url' ? bare(config.url ?? '') : bare(path)
  return (
    <div className="app-sheet flex items-center gap-3 px-4 py-3">
      <ServiceIcon service={service} className="size-4.5 flex-none" />
      <div className="flex min-w-0 flex-1 items-baseline gap-2 text-sm">
        <span className="shrink-0 font-medium">
          {image ? 'Image Docker' : PROVIDERS.find((entry) => entry.value === origin)?.label}
        </span>
        <span className="text-muted-foreground truncate">
          {image ? config.image : [repository, config.branch, config.composePath].filter(Boolean).join(' · ')}
        </span>
      </div>
      <Button variant="outline" size="sm" onClick={onChange}>
        <Pencil /> Changer
      </Button>
    </div>
  )
}
