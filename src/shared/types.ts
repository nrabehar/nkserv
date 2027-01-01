// Contrat entre la plateforme et l'agent. L'agent ne reçoit que des valeurs déjà contrôlées.
export type Limits = {
  cpu: number
  memoryMb: number
  pids: number
  diskMb: number
  services: number
  domains: number
  concurrentBuilds: number
  queuedDeployments: number
  buildCpu: number
  buildMemoryMb: number
  buildTimeoutSec: number
  sourceMb: number
  imageMb: number
  buildLogKb: number
}

export type Healthcheck = { test: string[]; intervalSec: number; timeoutSec: number; retries: number; startSec: number }

/** Options d'un fichier Compose qui resserrent un conteneur ou règlent son démarrage. */
export type UnitOptions = {
  /** Tâche unique, par exemple une migration : elle s'arrête une fois finie. */
  once?: boolean
  /** Conteneurs à attendre avant de démarrer celui-ci. */
  waitFor?: { unit: string; until: 'healthy' | 'done' }[]
  healthcheck?: Healthcheck
  capDrop?: string[]
  /** Ne rend que des droits ordinaires, après un « cap_drop: ALL ». */
  capAdd?: string[]
  readOnly?: boolean
  tmpfs?: { path: string; options: string[] }[]
  shmMb?: number
  pids?: number
}

export type Unit = UnitOptions & {
  name: string
  /** Nom joignable par les autres services, quand plusieurs instances le partagent. */
  alias?: string
  image: string
  command?: string[]
  entrypoint?: string[]
  user?: string
  workingDir?: string
  env: Record<string, string>
  cpu: number
  memoryMb: number
  volumes: { id: string; path: string; sizeMb: number }[]
  dependsOn: string[]
  /** Fichiers écrits dans le conteneur avant son démarrage. */
  files?: { path: string; content: string }[]
  /** Image fournie par la plateforme (bases de données) : la copie locale suffit. */
  curated?: boolean
}

export type BuildSpec = {
  url: string
  ref: string
  root: string
  mode: 'auto' | 'dockerfile' | 'static'
  dockerfile: string
  tag: string
  /** Étape du Dockerfile à construire. */
  target?: string
  /** Valeurs des « ARG », en plus des variables du service. */
  args?: Record<string, string>
  token?: string
  env?: Record<string, string>
}

export type RegistryAuth = { server: string; username: string; password: string }

export type DeploySpec = {
  /** Registres privés du propriétaire. */
  registries?: RegistryAuth[]
  deploymentId: string
  serviceId: string
  userId: string
  /** Environnement : les services qui le partagent se joignent entre eux. */
  networkId: string
  limits: Limits
  units: Unit[]
  /** Images à construire avant le démarrage, une par service qui a un dépôt. */
  builds?: BuildSpec[]
  /** Commande lancée avec la nouvelle image avant la bascule, par exemple les migrations. */
  release?: string
  web?: { unit: string; port: number; path: string; replicas?: number }
}

export type Sample = {
  containerId: string
  serviceId: string
  cpuUsec: number
  rxBytes: number
  txBytes: number
  diskRead: number
  diskWrite: number
  memoryBytes: number
  memoryMb: number
  at: number
}

export type ContainerState = {
  id: string
  serviceId: string
  deploymentId: string
  unit: string
  state: string
  oomKilled: boolean
  /** Dernier manque de mémoire, même suivi d'un redémarrage. */
  oomAt?: number
  exitCode: number
  restarts: number
  /** Depuis quand il tourne ; 0 s'il est arrêté. */
  uptimeSec?: number
}

/** Messages échangés sur la connexion sortante de l'agent. */
export type Msg =
  | { t: 'hello'; token: string; info: Record<string, unknown> }
  | { t: 'req'; id: string; method: string; params: unknown }
  | { t: 'res'; id: string; ok: boolean; value?: unknown; error?: string }
  | { t: 'event'; id: string; data: unknown }
  | { t: 'input'; id: string; data: unknown }
  | { t: 'samples'; samples: Sample[]; containers: ContainerState[] }

/** Le même message des deux côtés : la plateforme reconstruit alors l'image. */
export const IMAGE_GONE = 'Cette version n’est plus conservée'

export const containerName = (deploymentId: string, unit: string) => `nk-${deploymentId.slice(0, 13)}-${unit}`
