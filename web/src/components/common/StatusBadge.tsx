import { cn } from 'cn'
import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Moon,
  CircleMinus,
  CirclePause,
  LoaderCircle,
  type LucideIcon,
} from 'lucide-react'

import type { ReactNode } from 'react'

export type Tone = 'success' | 'warning' | 'danger' | 'neutral'
type Status = { tone: Tone; icon: LucideIcon; label: string; spin?: boolean }

const busy = (label: string): Status => ({ tone: 'warning', icon: LoaderCircle, label, spin: true })
const good = (label: string): Status => ({ tone: 'success', icon: CircleCheck, label })
const bad = (label: string): Status => ({ tone: 'danger', icon: CircleAlert, label })

const STATUSES: Record<string, Status> = {
  'en marche': good('En marche'),
  déploiement: busy('Déploiement'),
  pending: busy('À vérifier'),
  approved: good('Crédité'),
  rejected: bad('Refusé'),
  'en veille': { tone: 'neutral', icon: Moon, label: 'En veille' },
  arrêté: { tone: 'neutral', icon: CirclePause, label: 'Arrêté' },
  'jamais déployé': { tone: 'neutral', icon: CircleDashed, label: 'Jamais déployé' },
  'redémarre en boucle': bad('Redémarre en boucle'),
  'serveur injoignable': bad('Serveur injoignable'),
  inconnu: { tone: 'neutral', icon: CircleDashed, label: 'État inconnu' },
  live: good('En ligne'),
  queued: busy('En attente'),
  building: busy('Construction'),
  deploying: busy('Mise en ligne'),
  failed: bad('Échec'),
  done: good('Réussie'),
  canceled: { tone: 'neutral', icon: CircleMinus, label: 'Annulé' },
  replaced: { tone: 'neutral', icon: CircleMinus, label: 'Remplacé' },
  active: good('Actif'),
  suspended: bad('Suspendu'),
  online: good('Connecté'),
  offline: bad('Injoignable'),
  verified: good('Vérifié'),
  unverified: { tone: 'warning', icon: CircleDashed, label: 'À vérifier' },
}

const TONES: Record<Tone, string> = {
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-destructive',
  neutral: 'text-muted-foreground',
}

export const statusOf = (status: string): Status => STATUSES[status] ?? { tone: 'neutral', icon: CircleDashed, label: status }

/** L'icône et le texte disent l'état ; la couleur ne fait que le renforcer. */
export function StatusBadge({ status, label: short, className }: { status: string; label?: ReactNode; className?: string }) {
  const { tone, icon: Icon, label, spin } = statusOf(status)
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap', TONES[tone], className)}>
      <Icon className={cn('size-3.5', spin && 'animate-spin')} aria-hidden />
      {short ?? label}
    </span>
  )
}
