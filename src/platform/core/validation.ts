import { HttpError } from './errors.ts'

export const UUID_TEXT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const badRequest = (message: string): never => {
  throw new HttpError(400, message)
}

export const parseString = (value: unknown, name: string, max = 200): string =>
  typeof value === 'string' && value.trim() && value.length <= max && !/[\0\r\n]/.test(value)
    ? value.trim()
    : badRequest(`${name} : texte invalide`)

export const parseSlug = (value: unknown, name: string): string =>
  typeof value === 'string' && /^[a-z0-9]([a-z0-9-]{0,30}[a-z0-9])?$/.test(value)
    ? value
    : badRequest(`${name} : lettres minuscules, chiffres et tirets, 32 caractères au plus`)

export const parseNumber = (value: unknown, name: string, min: number, max: number): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
    ? value
    : badRequest(`${name} : nombre entre ${min} et ${max}`)

export const parseInteger = (value: unknown, name: string, min: number, max: number): number =>
  Number.isInteger(parseNumber(value, name, min, max)) ? (value as number) : badRequest(`${name} : nombre entier attendu`)

export const parseChoice = <T extends string>(value: unknown, name: string, all: readonly T[]): T =>
  all.includes(value as T) ? (value as T) : badRequest(`${name} : valeur attendue parmi ${all.join(', ')}`)
