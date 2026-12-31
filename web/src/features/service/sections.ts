import {
  Box,
  Clock,
  FileCog,
  Gauge,
  Globe,
  HardDrive,
  KeyRound,
  type LucideIcon,
  Rocket,
  ScrollText,
  SlidersHorizontal,
  SquareTerminal,
} from 'lucide-react'
import type { Access, ServiceKind } from '@/api/types'

export type Section = { slug: string; label: string; icon: LucideIcon; needs?: 'write' | 'owner' }

export const SERVICE_SECTIONS: { label: string; sections: Section[] }[] = [
  {
    label: 'Suivre',
    sections: [
      { slug: '', label: 'Général', icon: Box },
      { slug: 'surveillance', label: 'Surveillance', icon: Gauge },
      { slug: 'deploiements', label: 'Déploiements', icon: Rocket },
      { slug: 'journaux', label: 'Journaux', icon: ScrollText },
      { slug: 'terminal', label: 'Terminal', icon: SquareTerminal, needs: 'write' },
    ],
  },
  {
    label: 'Configurer',
    sections: [
      { slug: 'variables', label: 'Variables', icon: KeyRound, needs: 'write' },
      { slug: 'fichiers', label: 'Fichiers', icon: FileCog, needs: 'write' },
      { slug: 'domaines', label: 'Domaines', icon: Globe },
      { slug: 'donnees', label: 'Données', icon: HardDrive },
      { slug: 'taches', label: 'Automatisation', icon: Clock },
      { slug: 'reglages', label: 'Réglages', icon: SlidersHorizontal, needs: 'owner' },
    ],
  },
]

/** Une base de données n'a ni adresse publique, ni fichiers à écrire. */
export const allows = ({ access, kind }: { access: Access; kind: ServiceKind }, section: Section) =>
  !(['domaines', 'fichiers'].includes(section.slug) && kind === 'database') &&
  (!section.needs || (section.needs === 'write' ? access !== 'viewer' : access === 'owner'))
