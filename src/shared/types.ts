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
  buildMinutes: number
  egressGb: number
}

export type Unit = {
  name: string
  image: string
  command?: string[]
  entrypoint?: string[]
  env: Record<string, string>
  cpu: number
  memoryMb: number
  volumes: { id: string; path: string; sizeMb: number }[]
  dependsOn: string[]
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
  token?: string
}

export type DeploySpec = {
  deploymentId: string
  serviceId: string
  userId: string
  projectId: string
  limits: Limits
  units: Unit[]
  build?: BuildSpec
  web?: { unit: string; port: number; path: string }
}

export type Sample = {
  containerId: string
  serviceId: string
  cpuUsec: number
  txBytes: number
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
  exitCode: number
  restarts: number
}

/** Messages échangés sur la connexion sortante de l'agent. */
export type Msg =
  | { t: 'hello'; token: string; info: Record<string, unknown> }
  | { t: 'req'; id: string; method: string; params: unknown }
  | { t: 'res'; id: string; ok: boolean; value?: unknown; error?: string }
  | { t: 'event'; id: string; data: unknown }
  | { t: 'input'; id: string; data: unknown }
  | { t: 'samples'; samples: Sample[]; containers: ContainerState[] }

export const containerName = (deploymentId: string, unit: string) => `nk-${deploymentId.slice(0, 13)}-${unit}`
