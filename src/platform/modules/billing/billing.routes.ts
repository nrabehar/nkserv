import type { FastifyInstance } from 'fastify'
import { queryMany } from '../../core/database.ts'
import { type ApiRequest } from '../../core/http.ts'
import { parseNumber } from '../../core/validation.ts'
import { audit } from '../audit/audit.service.ts'
import { METRICS } from './metrics.ts'
import { currentPrices } from './prices.ts'

export async function billingRoutes(app: FastifyInstance) {
  // --- Facturation
  app.get('/api/billing', async (req) => ({
    balance: Number(req.user.balance),
    spendCap: req.user.spend_cap === null ? null : Number(req.user.spend_cap),
    billed: req.user.billed,
    month: (
      await queryMany(
        `SELECT metric, sum(quantity)::float AS quantity, sum(amount)::float AS amount FROM usage_events WHERE user_id = $1 AND window_start >= date_trunc('month', now()) GROUP BY metric`,
        [req.user.id],
      )
    ).map((r) => ({ ...r, label: METRICS[r.metric as keyof typeof METRICS] })),
    services: await queryMany(
      `SELECT coalesce(s.name, 'service supprimé') AS name, sum(e.amount)::float AS amount FROM usage_events e LEFT JOIN services s ON s.id = e.service_id WHERE e.user_id = $1 AND e.window_start >= date_trunc('month', now()) GROUP BY 1 ORDER BY 2 DESC LIMIT 20`,
      [req.user.id],
    ),
    days: await queryMany(
      `SELECT to_char(window_start, 'YYYY-MM-DD') AS day, sum(amount)::float AS amount FROM usage_events WHERE user_id = $1 AND window_start > now() - interval '30 days' GROUP BY 1 ORDER BY 1`,
      [req.user.id],
    ),
    ledger: await queryMany(
      "SELECT id, kind, amount::float, note, at FROM ledger WHERE user_id = $1 AND kind <> 'usage' ORDER BY id DESC LIMIT 50",
      [req.user.id],
    ),
    prices: await currentPrices(),
  }))

  app.put<ApiRequest>('/api/billing/cap', async (req) => {
    const cap = req.body?.spendCap === null ? null : parseNumber(req.body?.spendCap, 'Plafond', 0.01, 1e6)
    await queryMany('UPDATE users SET spend_cap = $2 WHERE id = $1', [req.user.id, cap])
    await audit(req, 'facturation.plafond', undefined, { plafond: cap })
    return { ok: true }
  })
}
