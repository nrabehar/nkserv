import { type Row } from '../../core/database.ts'
import { badRequest, parseInteger, parseString } from '../../core/validation.ts'
import { frontUnit, storedUnits } from '../services/compose.parser.ts'

/** Les conteneurs d'un service Compose vers lesquels un domaine peut mener. */
export function composeTargets(service: Row): { name: string; port: number | null; front: boolean }[] {
  if (!service.config.composeEnc) return []
  const { units } = storedUnits(service)
  const front = units.find((unit) => unit.name === service.config.webUnit) ?? frontUnit(units)
  return units.map((unit) => ({ name: unit.name, port: unit.port ?? null, front: unit === front }))
}

// Pas de guillemet inversé ni d'espace : le chemin entre tel quel dans une règle du proxy.
const PATH = /^(\/[A-Za-z0-9._~-]+)*\/?$/

export function parsePath(value: unknown, label: string): string {
  if (value === undefined || value === '' || value === '/') return '/'
  const path = parseString(value, label, 200)
  if (!path.startsWith('/') || !PATH.test(path) || path.split('/').some((part) => part === '.' || part === '..'))
    badRequest(`${label} invalide`)
  return path.replace(/\/$/, '')
}

/** La destination et les options d'une route. `current` donne ce qui reste quand un champ est absent. */
export function parseRoute(body: any, service: Row, current?: Row) {
  const keep = <T>(value: unknown, previous: T, parse: (given: unknown) => T): T =>
    value === undefined ? previous : parse(value)
  const unit = keep(body.unit, current?.unit ?? null, (given) => {
    if (!given) return null
    if (service.kind !== 'compose' || !composeTargets(service).some((target) => target.name === given))
      badRequest('Conteneur inconnu dans ce service')
    return String(given)
  })
  const port = keep<number | null>(body.port, current?.port ?? null, (given) =>
    given ? parseInteger(Number(given), 'Port du conteneur', 1, 65535) : null,
  )
  return {
    unit,
    port,
    path: keep(body.path, current?.path ?? '/', (given) => parsePath(given, 'Chemin')),
    internalPath: keep(body.internalPath, current?.internal_path ?? '/', (given) => parsePath(given, 'Chemin interne')),
    stripPath: keep(body.stripPath, current?.strip_path ?? false, (given) => given === true),
    https: keep(body.https, current?.https ?? true, (given) => given !== false),
  }
}
