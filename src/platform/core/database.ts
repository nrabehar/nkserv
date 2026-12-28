import pg from 'pg'
import { config } from './config.ts'

pg.types.setTypeParser(20, Number)

// bigint : nos identifiants restent sous 2^53
export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 12 })

pool.on('error', (e) => console.error('connexion PostgreSQL perdue :', e.message))

export type Row = Record<string, any>

export type Db = { query(text: string, values?: unknown[]): Promise<pg.QueryResult<Row>> }

export const queryMany = async (sql: string, args: unknown[] = [], db: Db = pool): Promise<Row[]> =>
  (await db.query(sql, args)).rows

export const queryOne = async (sql: string, args: unknown[] = [], db: Db = pool): Promise<Row | undefined> =>
  (await db.query(sql, args)).rows[0]

export async function transaction<T>(work: (db: Db) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}
