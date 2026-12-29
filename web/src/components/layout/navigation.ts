import {
  Activity,
  ArrowDownUp,
  Blocks,
  CalendarClock,
  Container,
  CreditCard,
  Globe,
  House,
  LayoutGrid,
  type LucideIcon,
  Plug,
  Rocket,
  Settings,
  ShieldCheck,
} from 'lucide-react'
import type { Me } from '@/api/types'

export type NavItem = { label: string; icon: LucideIcon; to: string; also?: string[] }
export type NavGroup = { label: string; items: NavItem[] }

/** Une seule liste pour le menu latéral et la recherche. */
export const navigation = (role: Me['role']): NavGroup[] => [
  {
    label: 'Déployer',
    items: [
      { label: 'Accueil', icon: House, to: '' },
      { label: 'Projets', icon: LayoutGrid, to: 'projets', also: ['projet', 'service'] },
      { label: 'Déploiements', icon: Rocket, to: 'deploiements' },
    ],
  },
  {
    label: 'Exploiter',
    items: [
      { label: 'Surveillance', icon: Activity, to: 'surveillance' },
      { label: 'Conteneurs', icon: Container, to: 'conteneurs' },
      { label: 'Requêtes', icon: ArrowDownUp, to: 'requetes' },
      { label: 'Planifications', icon: CalendarClock, to: 'planifications' },
    ],
  },
  {
    label: 'Ressources',
    items: [
      { label: 'Domaines', icon: Globe, to: 'domaines' },
      { label: 'Catalogue', icon: Blocks, to: 'catalogue' },
    ],
  },
  {
    label: 'Gérer',
    items: [
      { label: 'Intégrations', icon: Plug, to: 'integrations' },
      { label: 'Abonnement', icon: CreditCard, to: 'abonnement' },
      { label: 'Compte', icon: Settings, to: 'compte' },
      ...(role === 'admin' ? [{ label: 'Administration', icon: ShieldCheck, to: 'admin' }] : []),
    ],
  },
]
