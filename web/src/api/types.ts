import type { Limits } from '../../../src/shared/types.ts'
export type { Limits }

export type Usage = Record<
  'services' | 'domains' | 'memory_mb' | 'volumes_mb' | 'images_mb' | 'backups_mb' | 'disk_mb' | 'build_minutes' | 'egress_gb',
  number
>
export type Notification = { id: number; message: string; read: boolean; at: string }
export type Me = {
  id: string
  email: string
  role: 'admin' | 'user'
  /** L'administrateur qui gère ce compte en ce moment. */
  actor: string | null
  plan: string
  /** Prix par mois de l'offre, fin de l'abonnement et son état. */
  price: number
  paidUntil: string | null
  subscription: 'free' | 'active' | 'grace' | 'expired'
  status: 'active' | 'suspended'
  suspendReason: string | null
  totp: boolean
  limits: Limits
  usage: Usage
  now: { cpu: number; memoryMb: number; netIn?: number; netOut?: number; diskRead?: number; diskWrite?: number }
  notifications: Notification[]
}

export type ServiceKind = 'git' | 'image' | 'compose' | 'database'
export type ServiceConfig = Partial<
  Record<
    'url' | 'branch' | 'root' | 'mode' | 'dockerfile' | 'image' | 'engine' | 'version' | 'healthPath' | 'composePath',
    string
  > & {
    port: number
  }
>
export type ServiceSummary = {
  id: string
  projectId: string
  environmentId: string
  name: string
  kind: ServiceKind
  config: ServiceConfig
  /** La source est indiquée : le service peut être déployé. */
  configured: boolean
  cpu: number
  memoryMb: number
  replicas: number
  autoDeploy: boolean
  backupEveryHours: number | null
  backupKeep: number
  previewsEnabled: boolean
  sleepAfterMinutes: number | null
  previewOf: string | null
  desired: 'running' | 'stopped'
  state: string
  currentDeployment: string | null
  units: { unit: string; state: string; restarts: number; oomKilled: boolean }[]
  now: { cpu: number; memoryMb: number; netIn?: number; netOut?: number; diskRead?: number; diskWrite?: number }
}
export type ServiceCardData = ServiceSummary & {
  url: string | null
  /** Chemins des volumes dans le conteneur. */
  volumes: string[]
  /** Services du même environnement dont ses variables donnent l'adresse. */
  uses: string[]
  lastDeployment: { status: string; trigger: string; error: string | null; createdAt: string } | null
}
/** Rôle de la personne connectée sur un projet ou un service. */
export type Access = 'owner' | 'developer' | 'viewer'
export type Environment = { id: string; name: string; isDefault: boolean }
export type Project = {
  id: string
  name: string
  tags: string[]
  server: string
  online: boolean
  role: Access
  /** Adresse du propriétaire, seulement pour un projet partagé avec vous. */
  owner?: string
  /** La production en premier. */
  environments: Environment[]
  services: ServiceCardData[]
}
export type Deployment = {
  id: string
  status: string
  trigger: string
  ref: string | null
  image: string
  error: string | null
  kept: boolean
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
}
export type Domain = {
  id: string
  hostname: string
  platform: boolean
  verified: boolean
  certificateExpiresAt: string | null
  url: string
  record?: { name: string; value: string }
  unit: string | null
  port: number | null
  path: string
  internalPath: string
  stripPath: boolean
  https: boolean
  enabled: boolean
}
export type Volume = { id: string; name: string; path: string; sizeMb: number; usedMb: number }
export type Backup = {
  volumeId: string | null
  offsite: boolean
  offsiteError: string | null

  id: string
  status: 'running' | 'done' | 'failed'
  sizeMb: number
  error: string | null
  createdAt: string
}
export type ServiceDetail = ServiceSummary & {
  /** Fin des adresses que la plateforme peut générer. */
  domainSuffix: string
  access: Access
  maintenance: boolean
  maintenancePage: { title: string; message: string }
  mainDomain: string | null
  /** Taille proposée d'après la consommation mesurée. */
  advice: {
    cpu: number
    memoryMb: number
    reason: 'manque' | 'trop'
    memoryPeakMb: number
    cpuUsed: number
  } | null
  /** `null` : site ouvert à tous ; absent pour un lecteur. */
  redirects: { from: string; to: string; permanent: boolean }[]
  protection?: { user: string; password: string } | null
  env: Record<string, string>
  compose?: string
  connection?: string
  hasGitToken: boolean
  /** Compte GitHub connecté dont vient le dépôt. */
  connectionId: string | null
  pushAnnounced: boolean
  hook?: { url: string; secret: string }
  domains: Domain[]
  /** Conteneurs d'un fichier Compose et leur port déclaré. */
  targets: { name: string; port: number | null; front: boolean }[]
  volumes: Volume[]
  backups: Backup[]
  deployments: Deployment[]
}

export type ApiToken = { id: string; name: string; scope: 'read' | 'write'; expiresAt: string }
export type AuditEntry = { id: number; email?: string; account?: string | null; action: string; ip: string | null; at: string }
export type Plan = { id: string; name: string; price: number; offered: boolean; limits: Limits }
export type AdminUser = {
  id: string
  email: string
  role: 'admin' | 'user'
  totp: boolean
  planId: string
  plan: string
  status: 'active' | 'suspended'
  suspendReason: string | null
  paidUntil: string | null
  overrides: Partial<Limits>
  limits: Limits
  usage: Usage
}
export type AdminUserService = { id: string; name: string; project: string; state: string }
export type Server = {
  id: string
  name: string
  online: boolean
  reservedMb: number
  warnings: { title: string; risk: string; steps: { label: string; command: string }[] }[]
  testMachine: boolean
  info: { docker?: string; cpus: number; memoryMb: number }
}
export type AdminOverview = { users: AdminUser[]; plans: Plan[]; servers: Server[]; audit: AuditEntry[] }
