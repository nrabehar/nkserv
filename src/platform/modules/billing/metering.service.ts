import { type Sample } from '../../../shared/types.ts'
import { queryMany, queryOne, transaction, type Db } from '../../core/database.ts'
import { CURRENT_WINDOW, WINDOW_SECONDS, type Metric } from './metrics.ts'

export async function recordUsage(db: Db, userId: string, serviceId: string, metric: Metric, quantity: number) {
  if (!(quantity > 0)) return
  await db.query(
    `INSERT INTO usage_open(user_id, service_id, metric, window_start, quantity) VALUES ($1,$2,$3,${CURRENT_WINDOW},$4)
    ON CONFLICT (service_id, metric, window_start) DO UPDATE SET quantity = usage_open.quantity + EXCLUDED.quantity`,
    [userId, serviceId, metric, quantity],
  )
}

/** Différence d'un compteur cumulé. Une valeur plus basse signifie que le conteneur a redémarré. */
export const counterDelta = (prev: number, now: number) => (now >= prev ? now - prev : now)

export async function ingestSamples(serverId: string, samples: Sample[]) {
  if (!samples.length) return
  const owners = new Map(
    (
      await queryMany(
        'SELECT s.id, s.user_id FROM services s JOIN projects p ON p.id = s.project_id WHERE p.server_id = $1 AND s.id = ANY($2)',
        [serverId, [...new Set(samples.map((s) => s.serviceId))]],
      )
    ).map((r) => [r.id, r.user_id]),
  )
  for (const sample of samples.toSorted((a, b) => a.at - b.at)) {
    const user = owners.get(sample.serviceId)
    if (!user || ![sample.cpuUsec, sample.txBytes, sample.memoryMb, sample.at].every((n) => Number.isFinite(n) && n >= 0))
      continue
    await transaction(async (db) => {
      const previous = await queryOne(
        'SELECT *, extract(epoch FROM at) * 1000 AS ms FROM container_counters WHERE container_id = $1 FOR UPDATE',
        [sample.containerId],
        db,
      )
      if (previous && sample.at <= Number(previous.ms)) return // déjà compté
      await db.query(
        `INSERT INTO container_counters VALUES ($1,$2,$3,$4,to_timestamp($5::float8 / 1000)) ON CONFLICT (container_id) DO UPDATE SET cpu_usec = EXCLUDED.cpu_usec, tx_bytes = EXCLUDED.tx_bytes, at = EXCLUDED.at`,
        [sample.containerId, sample.serviceId, sample.cpuUsec, sample.txBytes, sample.at],
      )
      await recordUsage(
        db,
        user,
        sample.serviceId,
        'cpu_hours',
        counterDelta(Number(previous?.cpu_usec ?? 0), sample.cpuUsec) / 3.6e9,
      )
      await recordUsage(
        db,
        user,
        sample.serviceId,
        'egress_gb',
        counterDelta(Number(previous?.tx_bytes ?? 0), sample.txBytes) / 1e9,
      )
      // Un trou de mesure n'est facturé que 60 s au plus : le doute profite à l'utilisateur.
      if (previous)
        await recordUsage(
          db,
          user,
          sample.serviceId,
          'memory_gb_hours',
          ((sample.memoryMb / 1024) * Math.min(sample.at - Number(previous.ms), 60_000)) / 3.6e6,
        )
    })
  }
}

export async function meterDisk() {
  await queryMany(`INSERT INTO usage_open(user_id, service_id, metric, window_start, quantity)
    SELECT user_id, service_id, 'disk_gb_hours', ${CURRENT_WINDOW}, sum(size_mb) / 1024.0 * ${WINDOW_SECONDS} / 3600.0 FROM volumes GROUP BY user_id, service_id
    ON CONFLICT (service_id, metric, window_start) DO NOTHING`)
}
