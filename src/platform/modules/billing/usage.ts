// Ce que l'agent mesure et qu'on garde : le trafic et les builds du mois. Les courbes ne sont pas conservées.
import { type Sample } from '../../../shared/types.ts'
import { pool, queryMany, queryOne, transaction, type Db } from '../../core/database.ts'

export type Metric = 'egress_gb' | 'ingress_gb' | 'build_minutes'

export async function recordUsage(userId: string, serviceId: string, metric: Metric, quantity: number, db: Db = pool) {
  if (!(quantity > 0)) return
  await db.query(
    `INSERT INTO usage_daily(user_id, service_id, metric, day, quantity) VALUES ($1,$2,$3,current_date,$4)
     ON CONFLICT (service_id, metric, day) DO UPDATE SET quantity = usage_daily.quantity + EXCLUDED.quantity`,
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
        `INSERT INTO container_counters(container_id, service_id, cpu_usec, tx_bytes, rx_bytes, at)
         VALUES ($1,$2,$3,$4,$5,to_timestamp($6::float8 / 1000)) ON CONFLICT (container_id) DO UPDATE SET
         cpu_usec = EXCLUDED.cpu_usec, tx_bytes = EXCLUDED.tx_bytes, rx_bytes = EXCLUDED.rx_bytes, at = EXCLUDED.at`,
        [sample.containerId, sample.serviceId, sample.cpuUsec, sample.txBytes, sample.rxBytes ?? 0, sample.at],
      )
      const sent = counterDelta(Number(previous?.tx_bytes ?? 0), sample.txBytes)
      await recordUsage(user, sample.serviceId, 'egress_gb', sent / 1e9, db)
      const received = counterDelta(Number(previous?.rx_bytes ?? 0), sample.rxBytes ?? 0)
      await recordUsage(user, sample.serviceId, 'ingress_gb', received / 1e9, db)
      // Plus que le bruit du réseau : quelqu'un s'est servi du service.
      if (previous && sent > 1024) await db.query('UPDATE services SET last_activity = now() WHERE id = $1', [sample.serviceId])
    })
  }
}
