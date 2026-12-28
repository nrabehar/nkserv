import type { Limits } from '../../../src/shared/types.ts'
export type { Limits }

export type Usage = Record<
  | 'services'
  | 'domains'
  | 'memory_mb'
  | 'volumes_mb'
  | 'images_mb'
  | 'backups_mb'
  | 'disk_mb'
  | 'build_minutes'
  | 'egress_gb'
  | 'spent',
  number
>
export type Notification = { id: number; message: string; read: boolean; at: string }
export type Me = {
  id: string
  email: string
  role: 'admin' | 'user'
  plan: string
  billed: boolean
  status: 'active' | 'suspended'
  suspendReason: string | null
  totp: boolean
  balance: number
  spendCap: number | null
  limits: Limits
  usage: Usage
  now: { cpu: number; memoryMb: number }
  notifications: Notification[]
}

export type ServiceKind = 'git' | 'image' | 'compose' | 'database'
export type ServiceConfig = Partial<
  Record<'url' | 'branch' | 'root' | 'mode' | 'dockerfile' | 'image' | 'engine' | 'healthPath', string> & { port: number }
>
export type ServiceSummary = {
  id: string
  projectId: string
  name: string
  kind: ServiceKind
  config: ServiceConfig
  cpu: number
  memoryMb: number
  autoDeploy: boolean
  desired: 'running' | 'stopped'
  state: string
  currentDeployment: string | null
  units: { unit: string; state: string; restarts: number; oomKilled: boolean }[]
  now: { cpu: number; memoryMb: number }
}
export type ServiceCardData = ServiceSummary & {
  url: string | null
  lastDeployment: { status: string; trigger: string; error: string | null; createdAt: string } | null
}
export type Project = { id: string; name: string; server: string; online: boolean; services: ServiceCardData[] }
export type Deployment = {
  id: string
  status: string
  trigger: string
  ref: string | null
  image: string
  error: string | null
  kept: boolean
  createdAt: string
}
export type Domain = {
  id: string
  hostname: string
  platform: boolean
  verified: boolean
  url: string
  record?: { name: string; value: string }
}
export type Volume = { id: string; name: string; path: string; sizeMb: number; usedMb: number }
export type Backup = {
  id: string
  status: 'running' | 'done' | 'failed'
  sizeMb: number
  error: string | null
  createdAt: string
}
export type ServiceDetail = ServiceSummary & {
  env: Record<string, string>
  compose?: string
  connection?: string
  hasGitToken: boolean
  hook?: { url: string; secret: string }
  domains: Domain[]
  volumes: Volume[]
  backups: Backup[]
  deployments: Deployment[]
}

export type Metric = 'cpu_hours' | 'memory_gb_hours' | 'disk_gb_hours' | 'egress_gb' | 'build_minutes'
export type Price = { metric: Metric; unitPrice: number }
export type Billing = {
  balance: number
  spendCap: number | null
  month: { metric: Metric; quantity: number; amount: number }[]
  services: { name: string; amount: number }[]
  days: { day: string; amount: number }[]
  ledger: { id: number; amount: number; note: string; at: string }[]
  prices: Price[]
}

export type ApiToken = { id: string; name: string; scope: 'read' | 'write'; expiresAt: string }
export type AuditEntry = { id: number; email?: string; action: string; ip: string | null; at: string }
export type Plan = { id: string; name: string; limits: Limits; billed: boolean }
export type AdminUser = {
  id: string
  email: string
  role: 'admin' | 'user'
  planId: string
  plan: string
  status: 'active' | 'suspended'
  suspendReason: string | null
  balance: number
  overrides: Partial<Limits>
  limits: Limits
  usage: Usage
}
export type Server = {
  id: string
  name: string
  online: boolean
  reservedMb: number
  warnings: string[]
  info: { docker?: string; cpus: number; memoryMb: number }
}
export type AdminOverview = { users: AdminUser[]; plans: Plan[]; servers: Server[]; prices: Price[]; audit: AuditEntry[] }
