import { Layers } from 'lucide-react'
import type { ServiceCardData, ServiceKind } from '@/api/types'
import { StackedCard } from '@/components/common/StackedCard'

const TYPES: { label: string; kinds: ServiceKind[] }[] = [
  { label: 'Applications', kinds: ['git', 'image'] },
  { label: 'Compose', kinds: ['compose'] },
  { label: 'Bases de données', kinds: ['database'] },
]

export function ServiceTypes({ services }: { services: ServiceCardData[] }) {
  return (
    <StackedCard title="Services par type" icon={Layers}>
      <div className="grid grid-cols-3 gap-4 sm:gap-8">
        {TYPES.map(({ label, kinds }) => {
          const count = services.filter((service) => kinds.includes(service.kind)).length
          return (
            <div key={label} className="flex min-w-0 flex-col gap-2">
              <span className="text-muted-foreground truncate text-xs">{label}</span>
              <span className="text-xl leading-7 font-semibold tracking-wide tabular-nums">{count}</span>
              <div aria-hidden className="bg-border h-1.5 overflow-hidden rounded-full">
                <div
                  className="bg-foreground h-full rounded-full"
                  style={{ width: `${services.length ? (count / services.length) * 100 : 0}%` }}
                />
              </div>
            </div>
          )
        })}
      </div>
    </StackedCard>
  )
}
