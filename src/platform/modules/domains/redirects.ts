// Redirections de chemins. L'utilisateur donne des chemins, jamais d'expression régulière : le proxy est commun à tous.
import { badRequest } from '../../core/validation.ts'

export type Redirect = { from: string; to: string; permanent: boolean }

const MAX = 50
// « /* » à la fin prend tout ce qui suit le chemin.
const FROM = /^(\/[A-Za-z0-9._~%@+-]+)*\/?(?:\/\*)?$/
const TARGET = /^(https?:\/\/[A-Za-z0-9.-]+(:\d{1,5})?)?(\/[A-Za-z0-9._~%@+-]*)*(\/\*)?(\?[A-Za-z0-9._~%=&+-]*)?$/

export function parseRedirects(value: unknown): Redirect[] {
  if (!Array.isArray(value)) return badRequest('Liste de redirections attendue')
  if (value.length > MAX) badRequest(`${MAX} redirections au plus`)
  const redirects = value.map((entry): Redirect => {
    const from = String(entry?.from ?? '')
    const to = String(entry?.to ?? '')
    if (from.length > 200 || !from.startsWith('/') || !FROM.test(from)) badRequest(`Chemin à rediriger invalide : ${from}`)
    // « //site » serait lu comme une autre adresse par le navigateur.
    if (!to || to.length > 500 || to.startsWith('//') || !TARGET.test(to)) badRequest(`Destination invalide : ${to}`)
    if (to.endsWith('/*') && !from.endsWith('/*'))
      badRequest(`« ${to} » reprend la suite du chemin : terminer « ${from} » par /*`)
    if (loops(from, to)) badRequest(`« ${from} » se redirige vers lui-même`)
    return { from, to, permanent: entry.permanent !== false }
  })
  if (new Set(redirects.map(({ from }) => from)).size < redirects.length) badRequest('Un même chemin est redirigé deux fois')
  return redirects
}

function loops(from: string, to: string): boolean {
  if (!to.startsWith('/')) return false
  const path = to.split('?')[0]!
  if (!from.endsWith('/*')) return path.replace(/\/$/, '') === from.replace(/\/$/, '')
  const base = from.slice(0, -2)
  return path === base || path.startsWith(`${base}/`)
}

/** L'expression que Traefik applique à l'adresse entière. */
export function redirectMiddleware({ from, to, permanent }: Redirect) {
  const wild = from.endsWith('/*')
  const path = (wild ? from.slice(0, -2) : from.replace(/\/$/, '')).replaceAll(/[.+]/g, '\\$&')
  const target = to.endsWith('/*') ? `${to.slice(0, -2)}\${3}` : to
  return {
    redirectRegex: {
      regex: wild ? `^(https?://[^/?]+)${path}((/[^?]*)?)(\\?.*)?$` : `^(https?://[^/?]+)${path}(/?)()(\\?.*)?$`,
      // Les paramètres de l'adresse suivent, sauf si la destination a les siens.
      replacement: `${to.startsWith('/') ? '${1}' : ''}${target}${to.includes('?') ? '' : '${4}'}`,
      permanent,
    },
  }
}
