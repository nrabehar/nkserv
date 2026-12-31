import type { Access, ServiceDetail, ServiceKind } from '@/api/types'

export type Section = {
  slug: string
  label: string
  /** Ouvert par un bouton de l'en-tête, pas par un onglet. */
  button?: boolean
  needs?: 'write' | 'owner'
  only?: ServiceKind[]
}

const WEB: ServiceKind[] = ['git', 'image', 'compose']

/** Les onglets d'un service. « Général » réunit les réglages. */
export const TABS: Section[] = [
  { slug: '', label: 'Général' },
  { slug: 'deploiements', label: 'Déploiements' },
  { slug: 'journaux', label: 'Journaux' },
  { slug: 'surveillance', label: 'Surveillance' },
  { slug: 'variables', label: 'Environnement', needs: 'write' },
  { slug: 'terminal', label: 'Terminal', needs: 'write', button: true },
]

/** Les parties de « Général », dans l'ordre ; chacune a son adresse. */
export const SETTINGS: Section[] = [
  { slug: 'source', label: 'Source', needs: 'owner', only: WEB },
  { slug: 'construction', label: 'Construction', needs: 'owner', only: ['git'] },
  { slug: 'connexion', label: 'Connexion', needs: 'write', only: ['database'] },
  { slug: 'domaines', label: 'Réseau', only: WEB },
  { slug: 'donnees', label: 'Volumes et sauvegardes' },
  { slug: 'fichiers', label: 'Fichiers', needs: 'write', only: WEB },
  { slug: 'taches', label: 'Tâches planifiées' },
  { slug: 'reglages', label: 'Ressources et veille', needs: 'owner' },
]

const permits = (access: Access, needs: Section['needs']) =>
  !needs || (needs === 'write' ? access !== 'viewer' : access === 'owner')

export const allows = ({ access, kind }: Pick<ServiceDetail, 'access' | 'kind'>, { needs, only }: Section) =>
  permits(access, needs) && (!only || only.includes(kind))
