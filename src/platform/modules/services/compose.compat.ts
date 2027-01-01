// Accepte les fichiers Compose courants : variables remplacées, options sans objet ici mises de côté.
// Ce qui donnerait accès au serveur n'est jamais mis de côté en silence : l'analyse qui suit le refuse.
import { badRequest } from '../../core/validation.ts'

type Object_ = Record<string, unknown>
const isObject = (value: unknown): value is Object_ => !!value && typeof value === 'object' && !Array.isArray(value)

/** Assurées par la plateforme (réseau, journaux, domaines), ou sans effet sur ce que fait le conteneur. */
const IGNORED = [
  'container_name',
  'hostname',
  'init',
  'labels',
  'logging',
  'mem_reservation',
  'memswap_limit',
  'networks',
  'platform',
  'pull_policy',
  'stdin_open',
  'stop_grace_period',
  'stop_signal',
  'tty',
]
/** Dans « deploy », seules les limites comptent. */
const IGNORED_DEPLOY = ['mode', 'replicas', 'restart_policy', 'update_config', 'labels', 'placement']

/** `$NOM`, `${NOM}`, `${NOM:-défaut}`, `${NOM:?message}` et `$$`, comme Docker Compose. */
export function interpolate(text: string, variables: Record<string, string>): string {
  return text.replace(
    /\$\$|\$\{([A-Za-z_]\w*)(?:(:?[-?+])([^}]*))?\}|\$([A-Za-z_]\w*)/g,
    (whole, braced, operator: string | undefined, other: string | undefined, bare) => {
      if (whole === '$$') return '$'
      const name: string = braced ?? bare
      const value = Object.hasOwn(variables, name) ? variables[name]! : undefined
      const usable = value !== undefined && !(operator?.startsWith(':') && !value)
      if (operator?.endsWith('+')) return usable ? other! : ''
      if (usable) return value
      if (operator?.endsWith('-')) return other!
      return badRequest(`Compose : variable « ${name} » absente de l’onglet Environnement du service`)
    },
  )
}

const deep = (value: unknown, change: (text: string) => string): unknown =>
  typeof value === 'string'
    ? change(value)
    : Array.isArray(value)
      ? value.map((entry) => deep(entry, change))
      : isObject(value)
        ? Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, deep(entry, change)]))
        : value

/** Découpe une commande comme le ferait un shell, sans interpréter autre chose que les guillemets. */
export function splitCommand(command: string): string[] {
  const out: string[] = []
  let end = -1
  for (const match of command.matchAll(/"((?:\\.|[^"\\])*)"|'([^']*)'|((?:\\.|[^\s"'\\])+)/g)) {
    const part = match[2] ?? (match[1] ?? match[3] ?? '').replace(/\\(.)/g, '$1')
    if (match.index === end) out[out.length - 1] += part
    else out.push(part)
    end = match.index + match[0].length
  }
  return out
}

const volumeName = (name: string) => name.toLowerCase().replaceAll(/[_.]+/g, '-')

function normalizeVolume(value: unknown): unknown {
  if (typeof value === 'string') {
    const parts = value.split(':')
    // « ro » n'est pas appliqué : le volume appartient au service lui-même.
    if (parts.length === 3 && /^(ro|rw|z|Z|ro,z|ro,Z|cached|delegated)$/.test(parts[2]!)) parts.pop()
    if (parts.length === 2 && /^[A-Za-z0-9]/.test(parts[0]!)) parts[0] = volumeName(parts[0]!)
    return parts.join(':')
  }
  if (!isObject(value)) return value
  const { type, source, target, read_only: _readOnly, ...rest } = value
  if (Object.keys(rest).length || !['volume', 'bind'].includes(String(type)) || !source || !target) return value
  return normalizeVolume(`${String(source)}:${String(target)}`)
}

/** Renvoie le fichier prêt à être contrôlé, et le nom des options mises de côté. */
export function normalizeCompose(root: Object_, variables: Record<string, string>): { root: Object_; ignored: string[] } {
  const ignored = new Set<string>()
  const drop = (object: Object_, keys: string[]) => {
    for (const key of keys)
      if (key in object) {
        delete object[key]
        ignored.add(key)
      }
  }
  const out = deep(root, (text) => interpolate(text, variables)) as Object_
  for (const key of Object.keys(out)) if (key.startsWith('x-')) delete out[key]
  drop(out, ['networks'])
  if (isObject(out.volumes))
    out.volumes = Object.fromEntries(
      Object.entries(out.volumes).map(([name, options]) => {
        if (isObject(options)) {
          if (options.driver === 'local') delete options.driver
          drop(options, ['labels', 'name'])
        }
        return [volumeName(name), options]
      }),
    )
  if (!isObject(out.services)) return { root: out, ignored: [...ignored] }
  for (const service of Object.values(out.services)) {
    if (!isObject(service)) continue
    drop(service, IGNORED)
    if (service.privileged === false) delete service.privileged
    // Déjà imposé à tous les conteneurs. Toute autre option de sécurité relâcherait la protection : refusée plus loin.
    if (Array.isArray(service.security_opt)) {
      service.security_opt = service.security_opt.filter((entry) => !/^no-new-privileges([:=]true)?$/.test(String(entry)))
      if (!(service.security_opt as unknown[]).length) delete service.security_opt
    }
    if (isObject(service.deploy)) {
      drop(service.deploy, IGNORED_DEPLOY)
      if (isObject(service.deploy.resources)) drop(service.deploy.resources, ['reservations'])
      if (!Object.keys(service.deploy).length || !Object.keys(service.deploy.resources ?? {}).length) delete service.deploy
    }
    // Les variables du service sont données à tous ses conteneurs : le fichier « .env » n'apporte rien de plus.
    const files = [service.env_file].flat()
    if (files.length && files.every((file) => /^(\.\/)?[\w-]*\.env(\.[\w-]+)?$/.test(String(file)))) drop(service, ['env_file'])
    // « NOM » seul reprend la valeur du service, déjà donnée au conteneur.
    if (Array.isArray(service.environment))
      service.environment = service.environment.filter((entry) => !/^[A-Za-z_]\w*$/.test(String(entry)))
    else if (isObject(service.environment))
      service.environment = Object.fromEntries(Object.entries(service.environment).filter(([, value]) => value !== null))
    for (const key of ['command', 'entrypoint'])
      if (typeof service[key] === 'string') service[key] = splitCommand(service[key] as string)
    if (Array.isArray(service.volumes)) {
      // Un chemin seul est un volume anonyme, perdu à chaque déploiement : le conteneur s'en passe.
      const named = service.volumes.filter((entry) => !/^\/[^:]*$/.test(String(entry)))
      if (named.length < service.volumes.length) ignored.add('volumes anonymes')
      service.volumes = named.map(normalizeVolume)
    }
  }
  return { root: out, ignored: [...ignored] }
}
