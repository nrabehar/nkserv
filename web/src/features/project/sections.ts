import { KeyRound, LayoutGrid, type LucideIcon, Rocket, SlidersHorizontal } from 'lucide-react'

export type ProjectSectionLink = { slug: string; label: string; icon: LucideIcon; owner?: boolean }

export const PROJECT_SECTIONS: ProjectSectionLink[] = [
  { slug: '', label: 'Services', icon: LayoutGrid },
  { slug: 'variables', label: 'Variables', icon: KeyRound, owner: true },
  { slug: 'deploiements', label: 'Déploiements', icon: Rocket },
  { slug: 'reglages', label: 'Réglages', icon: SlidersHorizontal },
]
