import { cn } from 'cn'
import { Check } from 'lucide-react'
import { formatMb, formatMoney, formatNumber } from '@/lib/format'
import type { Subscription } from './types.ts'

type Props = { subscription: Subscription; selected?: string; onSelect: (id: string) => void }

/** Les offres côte à côte, avec les mêmes lignes dans le même ordre. */
export function PlanCards({ subscription, selected, onSelect }: Props) {
  return (
    <div role="radiogroup" aria-label="Offres" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {subscription.plans.map((plan) => {
        const { limits } = plan
        const blocked = plan.tooSmall.length > 0
        const lines = [
          `${formatNumber(limits.cpu, 2)} cœur${limits.cpu >= 2 ? 's' : ''} par service au plus`,
          `${formatMb(limits.memoryMb)} de mémoire`,
          `${formatMb(limits.diskMb)} de disque`,
          `${limits.services} services`,
          `${limits.domains} domaines à vous`,
          `${limits.concurrentBuilds} build${limits.concurrentBuilds > 1 ? 's' : ''} à la fois`,
        ]
        return (
          <button
            key={plan.id}
            type="button"
            role="radio"
            aria-checked={selected === plan.id}
            disabled={blocked || !plan.price}
            onClick={() => onSelect(plan.id)}
            className={cn(
              'bg-card grid content-start gap-3 rounded-xl border p-5 text-left transition-colors',
              selected === plan.id ? 'border-foreground ring-foreground ring-1' : 'enabled:hover:border-foreground/30',
            )}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="font-semibold">{plan.name}</span>
              {plan.id === subscription.planId && <span className="bg-muted rounded-full px-2 py-0.5 text-xs">En cours</span>}
            </span>
            <span className="text-2xl font-semibold tabular-nums">
              {plan.price ? formatMoney(plan.price) : 'Gratuit'}
              {plan.price > 0 && <span className="text-muted-foreground text-xs font-normal"> par mois</span>}
            </span>
            <ul className="grid gap-1 text-sm">
              {lines.map((line) => (
                <li key={line} className="flex items-center gap-2">
                  <Check className="text-muted-foreground size-3.5 shrink-0" /> {line}
                </li>
              ))}
            </ul>
            {blocked && <span className="text-destructive text-xs">Trop petite : {plan.tooSmall.join(', ')}.</span>}
          </button>
        )
      })}
    </div>
  )
}
