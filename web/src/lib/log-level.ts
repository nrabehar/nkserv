/** Niveau d'une ligne de journal, deviné à partir de son texte. */
export type LogLevel = 'error' | 'warn' | 'success' | 'info'

// `\b` ignore les lettres accentuées : les bords de mot sont écrits à la main.
const words = (list: string) => new RegExp(`(?<![\\p{L}_])(${list})(?![\\p{L}_])`, 'iu')

const PATTERNS: [LogLevel, RegExp][] = [
  ['error', words('errors?|erreurs?|err!|fatal|panic|exception|failed|échec|a échoué')],
  ['warn', words('warn|warning|deprecated|avertissement')],
  ['success', words('success|successfully|done|created|built|compiled|healthy|started|réussie?|en ligne|prête?|listening|✓|✔')],
]

// « 0 errors » n'est pas une panne.
const NONE = /\b(0|no|aucune) (errors?|erreurs?|warnings?)\b/gi

export const logLevel = (line: string): LogLevel =>
  PATTERNS.find(([, pattern]) => pattern.test(line.replace(NONE, '')))?.[0] ?? 'info'
