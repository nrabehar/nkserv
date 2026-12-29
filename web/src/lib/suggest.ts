/** Propositions qui évitent de taper : noms, secrets, valeurs courantes. */
export const slugify = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 28)
    .replace(/-+$/, '')

export function uniqueName(base: string, taken: string[]): string {
  const stem = slugify(base) || 'service'
  if (!taken.includes(stem)) return stem
  let index = 2
  while (taken.includes(`${stem}-${index}`)) index++
  return `${stem}-${index}`
}

/** « https://forge/equipe/boutique.git » ou « registre/equipe/nginx:1.29 » donnent le dernier segment. */
export const nameFromSource = (source: string) =>
  slugify(
    source
      .replace(/[/]+$/, '')
      .split('/')
      .pop()!
      .replace(/\.git$/, '')
      .replace(/[:@].*$/, ''),
  )

const ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/** Sans caractères qui se confondent à la lecture (0 et O, 1 et l). */
export function randomSecret(length = 24): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length))
  return Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join('')
}
