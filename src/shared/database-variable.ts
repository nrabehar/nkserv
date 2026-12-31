const USUAL: Record<string, string> = { redis: 'REDIS_URL', mongodb: 'MONGODB_URI' }

/** Le nom que la plupart des applications lisent ; s'il est pris par autre chose, un nom tiré de la base. */
export function databaseVariable(
  engine: string | undefined,
  database: string,
  taken: Record<string, string>,
  url: string,
): string {
  const same = Object.keys(taken).find((name) => taken[name] === url)
  if (same) return same
  const usual = USUAL[engine ?? ''] ?? 'DATABASE_URL'
  if (!taken[usual]) return usual
  return `${database.replace(/[^a-z0-9]+/gi, '_').toUpperCase()}_URL`.replace(/^(\d)/, '_$1')
}
