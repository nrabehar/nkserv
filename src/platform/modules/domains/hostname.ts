import { badRequest, parseString } from '../../core/validation.ts'

export function parseHostname(value: unknown): string {
  const hostname = parseString(value, 'Domaine', 253).toLowerCase()
  return /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(hostname)
    ? hostname
    : badRequest('Domaine invalide')
}
