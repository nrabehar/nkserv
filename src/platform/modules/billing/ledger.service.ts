import { queryMany, queryOne, transaction } from '../../core/database.ts'
import { WINDOW_SECONDS } from './metrics.ts'

/** Clôt les fenêtres terminées : prix en vigueur, événement unique, écriture au registre et solde, en une transaction. */
export async function closeWindows(): Promise<number> {
  return transaction(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(727002)')
    const rows = await queryMany(
      `WITH done AS (DELETE FROM usage_open WHERE window_start < now() - make_interval(secs => ${WINDOW_SECONDS * 1.4}) RETURNING *)
      INSERT INTO usage_events(key, user_id, service_id, metric, quantity, unit_price, amount, window_start)
      SELECT d.service_id || ':' || d.metric || ':' || extract(epoch FROM d.window_start)::bigint, d.user_id, d.service_id, d.metric, d.quantity, x.price, round(d.quantity * x.price, 8), d.window_start
      FROM done d JOIN users u ON u.id = d.user_id JOIN plans p ON p.id = u.plan_id
      CROSS JOIN LATERAL (SELECT CASE WHEN p.billed THEN coalesce((SELECT unit_price FROM prices WHERE metric = d.metric AND valid_from <= d.window_start ORDER BY valid_from DESC, id DESC LIMIT 1), 0) ELSE 0 END AS price) x
      ON CONFLICT (key) DO NOTHING RETURNING id, user_id, amount`,
      [],
      db,
    )
    await db.query(
      `WITH s AS (SELECT user_id, max(id) AS last, sum(amount) AS total FROM usage_events WHERE id = ANY($1) GROUP BY user_id HAVING sum(amount) > 0),
      l AS (INSERT INTO ledger(user_id, kind, amount, ref, note) SELECT user_id, 'usage', -total, 'usage:' || last, 'Consommation' FROM s RETURNING user_id, amount)
      UPDATE users u SET balance = u.balance + l.amount FROM l WHERE u.id = l.user_id`,
      [rows.map((r) => r.id)],
    )
    return rows.length
  })
}

export async function addCredit(
  userId: string,
  amount: string,
  ref: string,
  note: string,
  kind: 'credit' | 'adjustment' = 'credit',
) {
  return transaction(async (db) => {
    const entry = await queryOne(
      'INSERT INTO ledger(user_id, kind, amount, ref, note) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (ref) DO NOTHING RETURNING amount',
      [userId, kind, amount, ref, note],
      db,
    )
    if (entry)
      await db.query('UPDATE users SET balance = balance + $2, balance_base = balance + $2 WHERE id = $1', [userId, entry.amount])
    return !!entry
  })
}
