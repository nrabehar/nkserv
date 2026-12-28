import type { Limits, Metric, ServiceKind } from '@/api/types'

export const METRIC_LABELS: Record<Metric, string> = {
  cpu_hours: 'Processeur utilisé',
  memory_gb_hours: 'Mémoire réservée',
  disk_gb_hours: 'Disque réservé',
  egress_gb: 'Trafic sortant',
  build_minutes: 'Construction',
}
export const METRIC_UNITS: Record<Metric, string> = {
  cpu_hours: 'cœur × heure',
  memory_gb_hours: 'Go × heure',
  disk_gb_hours: 'Go × heure',
  egress_gb: 'Go',
  build_minutes: 'minute',
}

export const LIMIT_GROUPS: { title: string; limits: [keyof Limits, string][] }[] = [
  {
    title: 'Ressources des applications',
    limits: [
      ['cpu', 'Cœurs'],
      ['memoryMb', 'Mémoire en Mo'],
      ['diskMb', 'Disque en Mo'],
      ['pids', 'Processus'],
    ],
  },
  {
    title: 'Nombres autorisés',
    limits: [
      ['services', 'Services'],
      ['domains', 'Domaines'],
      ['queuedDeployments', 'Déploiements en attente'],
      ['concurrentBuilds', 'Constructions simultanées'],
    ],
  },
  {
    title: 'Une construction',
    limits: [
      ['buildCpu', 'Cœurs'],
      ['buildMemoryMb', 'Mémoire en Mo'],
      ['buildTimeoutSec', 'Durée en secondes'],
      ['sourceMb', 'Sources en Mo'],
      ['imageMb', 'Image en Mo'],
      ['buildLogKb', 'Journal en Ko'],
    ],
  },
  {
    title: 'Par mois',
    limits: [
      ['buildMinutes', 'Minutes de construction'],
      ['egressGb', 'Trafic sortant en Go'],
    ],
  },
]

export const KIND_LABELS: Record<ServiceKind, string> = {
  git: 'Dépôt Git',
  image: 'Image Docker',
  compose: 'Docker Compose',
  database: 'Base de données',
}

export const TRIGGER_LABELS: Record<string, string> = {
  création: 'Création',
  manuel: 'Manuel',
  webhook: 'Push Git',
  'retour arrière': 'Retour arrière',
}

export const ACTION_LABELS: Record<string, string> = {
  connexion: 'Connexion',
  'admin.credit': 'Solde ajusté',
  'admin.offre.modifier': 'Offre modifiée',
  'admin.offre.creer': 'Offre créée',
  'admin.prix': 'Prix modifié',
  'admin.serveur.creer': 'Serveur ajouté',
  'admin.utilisateur.creer': 'Utilisateur créé',
  'admin.utilisateur.modifier': 'Utilisateur modifié',
  'compte.motdepasse': 'Mot de passe changé',
  'compte.2fa.activer': 'Double authentification activée',
  'compte.2fa.desactiver': 'Double authentification désactivée',
  'deploiement.annuler': 'Déploiement annulé',
  'domaine.ajouter': 'Domaine ajouté',
  'domaine.supprimer': 'Domaine retiré',
  'domaine.verifier': 'Domaine vérifié',
  'facturation.plafond': 'Plafond modifié',
  'jeton.creer': "Jeton d'API créé",
  'jeton.supprimer': "Jeton d'API révoqué",
  'projet.creer': 'Projet créé',
  'projet.supprimer': 'Projet supprimé',
  'sauvegarde.creer': 'Sauvegarde créée',
  'sauvegarde.restaurer': 'Sauvegarde restaurée',
  'service.creer': 'Service créé',
  'service.deployer': 'Déploiement demandé',
  'service.modifier': 'Service modifié',
  'service.supprimer': 'Service supprimé',
  'service.start': 'Service démarré',
  'service.stop': 'Service arrêté',
  'service.restart': 'Service redémarré',
  'terminal.ouvrir': 'Terminal ouvert',
  'terminal.fermer': 'Terminal fermé',
}

export const PENDING_STATUSES = ['queued', 'building', 'deploying']
