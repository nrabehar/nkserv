import { badRequest, parseString } from '../../core/validation.ts'

export function parseImage(value: unknown): string {
  const image = parseString(value, 'Image', 300)
  // Référence Docker : [hôte/]chemin[:tag][@digest]. Les images internes de nkserv sont réservées.
  if (
    !/^[a-z0-9]+([._:-][a-z0-9]+)*(\/[a-z0-9]+([._-]+[a-z0-9]+)*)*(:[A-Za-z0-9_][A-Za-z0-9_.-]{0,127})?(@sha256:[0-9a-f]{64})?$/.test(
      image,
    )
  )
    badRequest('Image : référence invalide')
  if (/(^|\/)nkserv(\/|:|$)/.test(image)) badRequest('Image : nom réservé à la plateforme')
  return image
}

export function parseEnv(value: unknown, names = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return badRequest('Variables : objet attendu')
  const out: Record<string, string> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (!names.test(key)) badRequest(`Variable « ${key.slice(0, 40)} » : nom invalide`)
    const val = entry === null ? '' : typeof entry === 'object' ? badRequest(`Variable ${key} : valeur invalide`) : String(entry)
    if (val.includes('\0')) badRequest(`Variable ${key} : valeur invalide`)
    out[key] = val
  }
  if (JSON.stringify(out).length > 65536) badRequest('Variables : 64 Ko au plus au total')
  return out
}

export function parseMountPath(value: unknown): string {
  const path = parseString(value, 'Chemin du volume')
  if (!/^\/[A-Za-z0-9._/-]+$/.test(path) || path.split('/').includes('..') || /^\/(proc|sys|dev|etc)(\/|$)/.test(path))
    badRequest(`Chemin de volume refusé : ${path}`)
  return path
}

export const parseGitRef = (value: unknown): string => {
  const branch = parseString(value, 'Branche', 200)
  return /^[A-Za-z0-9_][A-Za-z0-9._/-]*$/.test(branch) && !branch.includes('..') ? branch : badRequest('Branche invalide')
}

export const parseRelativePath = (value: unknown, name: string): string => {
  const slug = parseString(value, name)
  return /^[A-Za-z0-9._/-]+$/.test(slug) && !slug.startsWith('/') && !slug.startsWith('-') && !slug.split('/').includes('..')
    ? slug
    : badRequest(`${name} : chemin relatif au dépôt attendu`)
}
