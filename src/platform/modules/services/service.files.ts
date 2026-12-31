// Fichiers de configuration d'un service : écrits dans son conteneur avant le démarrage, sans passer par l'image.
import { decrypt } from '../../core/crypto.ts'
import { type Row } from '../../core/database.ts'
import { badRequest, parseSlug, parseString } from '../../core/validation.ts'

/** `unit` : le conteneur visé, pour un fichier Compose. */
export type ServiceFile = { path: string; content: string; unit?: string }

const MAX_FILES = 20
const MAX_BYTES = 512 * 1024
// Docker tient lui-même les trois derniers.
const FORBIDDEN = /^\/((proc|sys|dev)(\/|$)|etc\/(hosts|hostname|resolv\.conf)$)/

export function parseFilePath(value: unknown): string {
  const path = parseString(value, 'Chemin du fichier', 100)
  const valid = /^(\/[A-Za-z0-9._@+-]+)+$/.test(path) && !path.split('/').some((part) => part === '.' || part === '..')
  return valid && !FORBIDDEN.test(path) ? path : badRequest(`Chemin de fichier refusé : ${path}`)
}

/** `targets` : les conteneurs d'un service Compose ; vide pour les autres. */
export function parseFiles(value: unknown, targets: string[]): ServiceFile[] {
  if (!Array.isArray(value)) return badRequest('Liste de fichiers attendue')
  if (value.length > MAX_FILES) badRequest(`${MAX_FILES} fichiers au plus`)
  const files = value.map((entry): ServiceFile => {
    const path = parseFilePath(entry?.path)
    if (typeof entry.content !== 'string') badRequest(`Contenu attendu pour ${path}`)
    if (!targets.length) return { path, content: entry.content }
    const unit = parseSlug(entry.unit, 'Conteneur')
    if (!targets.includes(unit)) badRequest(`Conteneur inconnu : ${unit}`)
    return { path, content: entry.content, unit }
  })
  if (new Set(files.map((file) => `${file.unit ?? ''}:${file.path}`)).size < files.length)
    badRequest('Deux fichiers ont le même chemin')
  if (files.reduce((total, file) => total + Buffer.byteLength(file.content), 0) > MAX_BYTES)
    badRequest('Les fichiers dépassent 512 Ko au total : utiliser un volume')
  return files
}

const stored = (sealed: string | null): ServiceFile[] => (sealed ? JSON.parse(decrypt(sealed)) : [])
export const readFiles = (service: Row) => stored(service.files_enc)
/** Ceux du dépôt d'abord : un fichier saisi dans l'interface les remplace. */
export const allFiles = (service: Row) => [...stored(service.repository_files_enc), ...stored(service.files_enc)]

/** Ceux d'un conteneur : `name` est son nom, sans le numéro d'instance. */
export const filesOf = (files: ServiceFile[], name: string) =>
  files.filter((file) => !file.unit || file.unit === name).map(({ path, content }) => ({ path, content }))
