import {
  Blocks,
  Boxes,
  CreditCard,
  FolderKanban,
  HardDrive,
  House,
  type LucideIcon,
  Plug,
  Server,
  ShieldCheck,
} from 'lucide-react'
import type { Me } from '@/api/types'
import { ADMIN_SECTIONS } from '@/features/admin/sections'

export type NavItem = { label: string; icon: LucideIcon; to: string; also?: string[] }
export type SettingsGroup = { label: string; icon: LucideIcon; items: { label: string; to: string }[] }

/** Une page à plusieurs vues : les onglets et l'entrée du menu suivent la même liste. */
export const OVERVIEW = [
  { page: 'services', label: 'Services' },
  { page: 'domaines', label: 'Domaines' },
  { page: 'deploiements', label: 'Déploiements' },
  { page: 'planifications', label: 'Planifications' },
]
export const INFRASTRUCTURE = [
  { page: 'surveillance', label: 'Surveillance' },
  { page: 'conteneurs', label: 'Conteneurs' },
  { page: 'requetes', label: 'Requêtes' },
]

const pages = (views: { page: string }[]) => views.map((view) => view.page)

export const NAVIGATION: NavItem[] = [
  { label: 'Accueil', icon: House, to: '' },
  { label: 'Projets', icon: FolderKanban, to: 'projets', also: ['projet', 'service'] },
  { label: "Vue d'ensemble", icon: Boxes, to: 'services', also: pages(OVERVIEW) },
  { label: 'Infrastructure', icon: Server, to: 'surveillance', also: pages(INFRASTRUCTURE) },
  { label: 'Modèles', icon: Blocks, to: 'catalogue' },
]

/** Les réglages, par groupes repliables. */
export const settings = (role: Me['role']): SettingsGroup[] => [
  {
    label: 'Intégrations',
    icon: Plug,
    items: [
      { label: 'Git', to: 'integrations/depots' },
      { label: 'Registres', to: 'integrations/registres' },
      { label: 'Destinations S3', to: 'integrations/sauvegardes' },
      { label: 'Notifications', to: 'integrations/alertes' },
    ],
  },
  {
    label: 'Sécurité',
    icon: ShieldCheck,
    items: [
      { label: 'Compte et sessions', to: 'compte' },
      { label: "Jetons d'API", to: 'integrations/jetons' },
    ],
  },
  { label: 'Facturation', icon: CreditCard, items: [{ label: 'Abonnement', to: 'abonnement' }] },
  ...(role === 'admin'
    ? [
        {
          label: 'Administration',
          icon: HardDrive,
          items: ADMIN_SECTIONS.map((section) => ({
            label: section.label,
            to: section.slug ? `admin/${section.slug}` : 'admin',
          })),
        },
      ]
    : []),
]
