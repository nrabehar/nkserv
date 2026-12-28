import { type Limits } from '../../../shared/types.ts'
import { type Db, pool, queryOne, type Row } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'

export const LIMIT_KEYS = [
  'cpu',
  'memoryMb',
  'pids',
  'diskMb',
  'services',
  'domains',
  'concurrentBuilds',
  'queuedDeployments',
  'buildCpu',
  'buildMemoryMb',
  'buildTimeoutSec',
  'sourceMb',
  'imageMb',
  'buildLogKb',
  'buildMinutes',
  'egressGb',
] as const satisfies (keyof Limits)[]

export const mergeLimits = (user: Row): Limits => ({ ...user.limits, ...user.limit_overrides })

const USER_QUERY =
  'SELECT u.*, p.limits, p.billed, p.name AS plan_name FROM users u JOIN plans p ON p.id = u.plan_id WHERE u.id = $1'

export const getUser = async (id: string, db: Db = pool): Promise<Row> =>
  (await queryOne(USER_QUERY, [id], db)) ??
  (() => {
    throw new HttpError(404, 'Utilisateur introuvable')
  })()

/** Verrouille l'utilisateur : deux demandes simultanées ne peuvent pas dépasser ensemble un quota. */
export async function lockUser(id: string, db: Db): Promise<{ user: Row; limits: Limits }> {
  const user = await queryOne(USER_QUERY + ' FOR UPDATE OF u', [id], db)
  if (!user) throw new HttpError(404, 'Utilisateur introuvable')
  return { user, limits: mergeLimits(user) }
}

export const monthStart = "date_trunc('month', now())"

export async function getUsage(userId: string, db: Db = pool, except?: string) {
  const row = (await queryOne(
    `SELECT
    (SELECT count(*) FROM services WHERE user_id = $1)::int AS services,
    (SELECT count(*) FROM domains WHERE user_id = $1 AND NOT platform)::int AS domains,
    (SELECT coalesce(sum(memory_mb),0) FROM services WHERE user_id = $1 AND desired = 'running' AND id IS DISTINCT FROM $2)::int AS memory_mb,
    (SELECT coalesce(sum(size_mb),0) FROM volumes WHERE user_id = $1)::int AS volumes_mb,
    (SELECT coalesce(sum(image_mb),0) FROM deployments WHERE user_id = $1 AND image_kept)::int AS images_mb,
    (SELECT coalesce(sum(size_mb),0) FROM backups WHERE user_id = $1 AND status = 'done')::int AS backups_mb,
    (SELECT coalesce(sum(quantity),0) FROM (SELECT quantity FROM usage_events WHERE user_id = $1 AND metric = 'build_minutes' AND window_start >= ${monthStart}
      UNION ALL SELECT quantity FROM usage_open WHERE user_id = $1 AND metric = 'build_minutes') b)::float AS build_minutes,
    (SELECT coalesce(sum(quantity),0) FROM usage_events WHERE user_id = $1 AND metric = 'egress_gb' AND window_start >= ${monthStart})::float AS egress_gb,
    (SELECT coalesce(-sum(amount),0) FROM ledger WHERE user_id = $1 AND kind = 'usage' AND at >= ${monthStart})::float AS spent`,
    [userId, except ?? null],
    db,
  ))!
  return { ...row, disk_mb: row.volumes_mb + row.images_mb + row.backups_mb } as Record<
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
}

const assertWithin = (what: string, used: number, add: number, max: number, unit = '') => {
  if (used + add > max)
    throw new HttpError(
      409,
      `Quota dépassé (${what}) : ${used}${unit} utilisés, ${add}${unit} demandés, ${max}${unit} au maximum`,
    )
}

export function assertAccountActive(user: Row) {
  if (user.status !== 'active')
    throw new HttpError(403, `Compte suspendu : ${user.suspend_reason ?? 'contacter l’administrateur'}`)
}

export async function assertServiceFits(
  db: Db,
  user: Row,
  limits: Limits,
  want: { memoryMb: number; cpu: number; volumesMb: number; isNew: boolean; serviceId?: string },
) {
  const usage = await getUsage(user.id, db, want.serviceId)
  if (want.isNew) assertWithin('applications', usage.services, 1, limits.services)
  if (want.cpu > limits.cpu)
    throw new HttpError(409, `Quota dépassé (processeur) : ${want.cpu} cœurs demandés, ${limits.cpu} au maximum`)
  assertWithin('mémoire', usage.memory_mb, want.memoryMb, limits.memoryMb, ' Mo')
  if (want.volumesMb) assertWithin('disque', usage.disk_mb, want.volumesMb, limits.diskMb, ' Mo')
}
