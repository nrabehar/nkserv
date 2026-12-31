// Dokploy enregistre des expressions régulières ; nkserv, des chemins. Seules les formes sans ambiguïté sont traduites.
type Redirect = { from: string; to: string; permanent: boolean }
type DokployRedirect = { regex: string; replacement: string; permanent?: boolean }

const SCHEME = /^\^?(\()?https\??(\))?:\\?\/\\?\//
/** « N'importe quel domaine », avec ou sans groupe. */
const ANY_HOST = /^(\()?(?:\.[*+]|\[\^\/\](?:\*|\+))\??(\))?$/
const PATH = /^(\/[A-Za-z0-9_~%@-]+(?:\.[A-Za-z0-9_~%@.-]*)?)*\/?$/

/** Le texte que l'expression désigne, ou rien si elle en désigne plusieurs. */
function literal(pattern: string): string | undefined {
  const text = pattern.replace(/\\([./-])/g, '$1')
  return /[\\^$*+?()[\]{}|]/.test(text) ? undefined : text
}

function convertRedirect({ regex, replacement, permanent }: DokployRedirect, hosts: string[]): Redirect | undefined {
  const scheme = SCHEME.exec(regex)
  if (!scheme || !scheme[1] !== !scheme[2]) return
  const rest = regex.slice(scheme[0].length).replaceAll('\\/', '/')
  // La barre d'un [^/] ne termine pas le domaine.
  const cut = /^(?:\[\^\/\]|[^/])*/.exec(rest)![0].length
  const [hostPattern, pathPattern] = [rest.slice(0, cut), rest.slice(cut)]
  const anyHost = ANY_HOST.exec(hostPattern)
  if (anyHost && !anyHost[1] !== !anyHost[2]) return
  const host = anyHost ? undefined : literal(hostPattern)
  // Chez nkserv une redirection vaut pour tous les domaines du service.
  if (!anyHost && (hosts.length !== 1 || host !== hosts[0])) return

  const tail = /^(.*?)\/(?:(\()?\.\*\)?)\$?$/.exec(pathPattern)
  if (!tail && !pathPattern.endsWith('$')) return
  const path = literal(tail ? tail[1]! : pathPattern.slice(0, -1))
  if (path === undefined || !PATH.test(path) || (!tail && !path)) return

  let group = scheme[1] ? 1 : 0
  const groups: Record<string, string> = scheme[1] ? { 1: 'https' } : {}
  if (anyHost?.[1]) groups[++group] = '\0'
  if (tail?.[2]) groups[++group] = '*'
  const to = replacement
    .replace(/\$(?:\{(\d+)\}|(\d+))/g, (whole, braced, bare) => groups[braced ?? bare] ?? whole)
    // Le même domaine s'écrit sans son nom.
    .replace(/^https?:\/\/([^/?]+)(?=\/)/, (whole, name) => (name === '\0' || name === hosts[0] ? '' : whole))
  if (/[\0$]/.test(to) || (to.includes('*') && !/^[^*]*\/\*$/.test(to))) return
  return { from: tail ? `${path}/*` : path, to, permanent: permanent !== false }
}

/** Les redirections traduites, et celles à refaire à la main. */
export function convertRedirects(list: DokployRedirect[], hosts: string[]) {
  const redirects: Redirect[] = []
  const left: string[] = []
  for (const entry of list) {
    const redirect = convertRedirect(entry, hosts)
    if (redirect && !redirects.some(({ from }) => from === redirect.from)) redirects.push(redirect)
    else left.push(entry.regex)
  }
  return { redirects, left }
}
