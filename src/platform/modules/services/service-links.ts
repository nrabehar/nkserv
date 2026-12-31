// Quels services se servent d'un autre, d'après leurs propres variables. Aucune valeur ne sort d'ici.

type Source = { id: string; name: string; environmentId: string; env: Record<string, string>; compose?: string }

/** Une clé qui désigne une machine : seule, elle peut valoir le nom nu d'un service. */
const HOST_KEY = /HOST|SERVER|ADDR|URL|URI|ENDPOINT/i
const COMPOSE_LINE = /^\s*(?:-\s*)?["']?([A-Za-z_][A-Za-z0-9_]*)["']?\s*[:=]\s*["']?(.*?)["']?\s*$/

const entriesOf = ({ env, compose }: Source): [string, string][] => [
  ...Object.entries(env),
  ...(compose ?? '').split('\n').flatMap((line): [string, string][] => {
    const match = COMPOSE_LINE.exec(line)
    return match ? [[match[1]!, match[2]!]] : []
  }),
]

/** `postgres://u:p@base:5432/x`, `http://api/`, `base:6379` ou `DB_HOST=base`. */
function mentions(key: string, value: string, name: string): boolean {
  if (value === name) return HOST_KEY.test(key)
  // Les noms sont des slugs : rien à échapper.
  return new RegExp(`(?://|@|,)${name}(?=$|[:/,?])|^${name}:\\d+(?=$|[/,])`).test(value)
}

/** Pour chaque service, les identifiants de ceux qu'il utilise dans le même environnement. */
export function linksBetween(services: Source[]): Map<string, string[]> {
  return new Map(
    services.map((service) => {
      const entries = entriesOf(service)
      const used = services.filter(
        (other) =>
          other.id !== service.id &&
          other.environmentId === service.environmentId &&
          entries.some(([key, value]) => mentions(key, value, other.name)),
      )
      return [service.id, used.map((other) => other.id)]
    }),
  )
}
