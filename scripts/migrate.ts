import { readdirSync, readFileSync } from 'node:fs'
import { pool, transaction } from '../src/platform/core/database.ts'

const dir = new URL('../src/platform/migrations/', import.meta.url)
await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())')
for (const name of readdirSync(dir)
  .filter((f) => f.endsWith('.sql'))
  .sort()) {
  await transaction(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(727001)')
    if ((await db.query('SELECT 1 FROM schema_migrations WHERE name = $1', [name])).rows.length) return
    await db.query(readFileSync(new URL(name, dir), 'utf8'))
    await db.query('INSERT INTO schema_migrations(name) VALUES ($1)', [name])
    console.log('appliquée :', name)
  })
}
await pool.end()
