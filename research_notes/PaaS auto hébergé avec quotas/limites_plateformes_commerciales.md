# Commercial PaaS: limits, metering, enforcement, billing

Vendor docs read 2026-12-28; USD list prices. Recommendations are my inferences, not vendor statements.

## 1. Limits per plan

| | Build machine | Build timeout | Concurrent builds | Log retention |
|---|---|---|---|---|
| [Vercel](https://vercel.com/docs/limits) | [2 vCPU/8 GB Hobby, up to 30/60 paid; 64 GB disk](https://vercel.com/docs/builds/managing-builds) | 45 min | 1 Hobby, up to 500 Pro | 1 h / 1 day / 3 days |
| [Render](https://render.com/docs/build-pipeline) | 2 CPU/8 GB or 16/64; 16 GB disk | 120 min | 1 per service | [7 / 14 / 30 days](https://render.com/docs/logging) |
| [Railway](https://railway.com/pricing.md) | not published | not verified | 1 Free, 3 Hobby, 10 Pro | 3 / 7 / 30 days |
| [Heroku](https://devcenter.heroku.com/articles/limits) | ~12 GB RAM | 25 min | 10, or 300 with payment history | last 1,500 lines |

- Included build minutes: Render 500 / 1,000 / 5,000 (Hobby/Pro/Scale) — [Render](https://render.com/pricing). Railway builds are free — [Railway](https://docs.railway.com/pricing/plans).
- Sizes: Vercel CLI upload 100 MB Hobby, 1 GB Pro — [Vercel](https://vercel.com/docs/limits). Railway image 4 GB Free, 100 GB Hobby — [Railway](https://docs.railway.com/pricing/plans). Heroku slug 1,000 MB, OCI image 5 GB — [Heroku](https://devcenter.heroku.com/articles/limits).
- Vercel deploys: 100/day Hobby, 6,000 Pro, plus hourly and 5-minute windows — [Vercel](https://vercel.com/docs/limits).
- Railway per service: Free 1 vCPU/0.5 GB/0.5 GB volume; Hobby 48 vCPU/48 GB/5 GB across 6 replicas — [Railway](https://docs.railway.com/pricing/plans). Projects: 1 Free, 50 Hobby, 100 Pro — [Railway](https://railway.com/pricing.md).
- Render Hobby: 25 services, 5 GB bandwidth — [Render](https://render.com/pricing).
- Northflank defaults: 8 vCPU, 16 GiB, 2 GiB ephemeral per instance; 100 projects, 500 services — [Northflank](https://northflank.com/docs/v1/application/billing/resource-plans-and-quotas).
- Log caps, excess dropped: Railway 500 lines/s per replica — [Railway](https://docs.railway.com/observability/logs); Render 6,000/min per instance — [Render](https://render.com/docs/logging).

## 2. When a limit is hit

- **Rate**: HTTP 429 with `Retry-After` — [Vercel](https://vercel.com/docs/limits). **Concurrency**: queued — [Vercel](https://vercel.com/docs/builds/build-queues).
- **Build RAM, disk or time**: build cancelled — [Render](https://render.com/docs/build-pipeline).
- **CPU**: throttled. Fly.io shared vCPU gets 5 ms per 80 ms, plus burst credit — [Fly.io](https://docs.fly.io/machines/cpu-performance).
- **Memory**: Heroku shared dynos swap, then are killed at 2x quota — [Heroku](https://devcenter.heroku.com/articles/limits).
- **Build minutes**: Render buys more automatically; at the spend limit or without a card, builds stop but running services stay up — [Render](https://render.com/docs/build-pipeline).
- **Free allowance**: Railway stops services until next cycle and keeps volumes — [Railway](https://docs.railway.com/pricing/free-plan). Fly.io switches to pay-as-you-go and bills the whole month — [Fly.io](https://docs.fly.io/about/free-plan).

**Spend caps**
- Railway: soft email alert, or hard limit that stops all workloads; reminders at 75/90/100%; automatic redeploy once raised — [Railway](https://docs.railway.com/pricing/cost-control).
- Vercel: alerts at 50/75/100%; pausing is optional and checked every few minutes, so overshoot happens — [Vercel](https://vercel.com/docs/spend-management).
- Fly.io: alerts only, no cap — [Fly.io](https://docs.fly.io/about/billing).

**Unpaid balance**
- Northflank pauses services after 7 days, then deletes databases and volumes — [Northflank](https://northflank.com/docs/v1/application/billing/pay-an-invoice).
- Railway retries, warns, stops; automatic redeploy if paid within 30 days — [Railway](https://docs.railway.com/pricing/faqs).

## 3. Metering

- **Measured use**: Railway, per-minute CPU and RAM — [Railway](https://docs.railway.com/pricing/plans). Vercel Active CPU excludes I/O wait; memory in GB-hours — [Vercel](https://vercel.com/docs/functions/usage-and-pricing).
- **Allocated size × running time**: Fly.io per second — [Fly.io](https://docs.fly.io/about/billing); Heroku wall-clock — [Heroku](https://devcenter.heroku.com/articles/usage-and-billing).
- Vercel builds: minutes rounded up × vCPU — [Vercel](https://vercel.com/docs/builds/managing-builds).
- Railway shows current and estimated end-of-period cost — [Railway](https://docs.railway.com/projects/project-usage). Northflank refreshes hourly — [Northflank](https://northflank.com/docs/v1/application/billing/monitor-spending).

## 4. Build queues

- Vercel: FIFO, optional production priority — [Vercel](https://vercel.com/docs/builds/managing-builds). Per branch, the current build finishes, intermediate commits are skipped, the newest is built — [Vercel](https://vercel.com/docs/builds/build-queues).
- Render: "Wait" (default since July 2025) or "Override", which cancels the running deploy — [Render](https://render.com/docs/deploys).
- Railway separates build and deploy queues — [Railway](https://railway.com/changelog/2025-06-05-deploy-concurrency) — and delays Free users under load — [Railway](https://docs.railway.com/deployments/reference).

## 5. Deployment lifecycle

- Render API states: `queued`, `build_in_progress`, `pre_deploy_in_progress`, `update_in_progress`, `live`, `deactivated`, `canceled`, and one `_failed` state per phase — [Render](https://api-docs.render.com/reference/list-deploys).
- Render: new instances must be healthy within 15 min, otherwise the old version stays. Running instances leave rotation after 15 s of failures and restart after 60 s — [Render](https://render.com/docs/health-checks). Old version gets SIGTERM 60 s after the switch, SIGKILL 30 s later — [Render](https://render.com/docs/deploys).
- Railway health timeout: 300 s; a volume means brief downtime — [Railway](https://docs.railway.com/deployments/healthchecks).
- Rollback: Render redeploys the old artefact and disables auto-deploy — [Render](https://render.com/docs/rollbacks). Heroku does not roll back databases — [Heroku](https://devcenter.heroku.com/articles/releases).

## 6. Free-tier abuse

- Sleep: Render after 15 min without inbound traffic, ~1 min wake — [Render](https://render.com/docs/free); Railway after 5-10 min without outbound traffic — [Railway](https://docs.railway.com/deployments/serverless); Heroku Eco after 30 min — [Heroku](https://devcenter.heroku.com/articles/eco-dyno-hours).
- Northflank requires a card even on free — [Northflank](https://northflank.com/docs/v1/application/billing/pricing-on-northflank). Railway restricts network access for unverified trials — [Railway](https://docs.railway.com/pricing/free-plan).
- Render blocks SMTP ports on free services — [Render](https://render.com/docs/free). Railway bans mining and uses automated detection — [Railway](https://docs.railway.com/platform/trust-and-safety).

## 7. Rates

| | CPU | RAM | Disk GB-month | Egress GB | Build |
|---|---|---|---|---|---|
| [Railway](https://docs.railway.com/pricing/plans) | $20/vCPU-month | $10/GB-month | $0.15 | $0.05 | free |
| [Northflank](https://northflank.com/pricing) | $0.01667/vCPU-h | $0.00833/GB-h | $0.117 | $0.06 | billed |
| [Render](https://render.com/pricing) | 1 CPU + 2 GB = $25/month | bundled | $0.25 | $0.15 | $5/1,000 min |
| [Fly.io](https://docs.fly.io/about/pricing) | presets from $2.19/month | +$6/GB-month | $0.15 | $0.02-0.12 | free |

- Allowance: Railway's $5 or $20 fee is a minimum spend; only the excess is billed — [Railway](https://docs.railway.com/pricing/understanding-your-bill).
- Prepaid: Netlify pauses projects at zero credits; recharge is opt-in — [Netlify](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/how-credits-work/).
- Hybrid: Northflank invoices at each $50 of usage by default — [Northflank](https://northflank.com/docs/v1/application/billing/billing-thresholds).

## 8. Billing design

- Databricks keeps usage facts immutable, corrects by reversal plus restatement, deduplicates by event ID, and updates balances transactionally — [Databricks](https://www.databricks.com/blog/building-databricks-cross-cloud-billing-and-rating-engine).
- Lago: deduplicates by `transaction_id`, assigns late events by timestamp — [Lago](https://getlago.com/docs/guide/events/ingesting-usage) — and rounds the aggregate, not each event — [Lago](https://getlago.com/docs/guide/billable-metrics/rounding).
- **Lago**: AGPLv3 — [README](https://github.com/getlago/lago); wallets included, real-time balance is a premium add-on — [Lago](https://getlago.com/docs/guide/wallet-and-prepaid-credits/overview).
- **OpenMeter**: metering and entitlements, beta releases — [README](https://github.com/openmeterio/openmeter); its compose file includes Kafka, ClickHouse and PostgreSQL — [compose](https://github.com/openmeterio/openmeter/blob/master/docker-compose.yaml).

## Recommendations

1. Give each quota a type (count, size, rate, monthly consumption) and an action (reject, queue, throttle, kill, bill, stop).
2. Queue: one running and one replaceable pending build per service and branch, a per-user cap, a global cap from host RAM, round-robin between users.
3. On exhaustion, block builds first, stop workloads second, delete data much later. Store the stop reason.
4. For untrusted users, prefer prepaid balance with alerts and a stop at zero, with a margin for metering delay.
5. Bill allocated RAM and disk; bill CPU from cumulative cgroup counters.
6. Use a PostgreSQL append-only ledger: event key `resource+metric+window`, dated price versions, decimal amounts, rounding once per invoice line. An external engine looks too heavy for one server.
7. Keep images if recent OR among the last K deploys.
8. Limit builds as strictly as running apps; both can mine.

## Not verified

- Railway build timeouts: search extracts suggest 10/40/90 min (Free/Hobby/Pro), but a forum post disagrees.
- Netlify build specs (support posts only); Fly.io and Northflank build limits.
- Maximum queued builds, metering sampling intervals, mining-detection rules: no vendor figure found.
- Dunning schedules for Vercel, Render and Fly.io.
- Price-versioning practice (my inference) and the self-hosting footprint of Lago or OpenMeter.
