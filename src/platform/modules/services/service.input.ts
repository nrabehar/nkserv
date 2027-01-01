import { config as platformConfig } from '../../core/config.ts'
import { decrypt, encrypt } from '../../core/crypto.ts'
import { type Db, type Row } from '../../core/database.ts'
import { badRequest, parseChoice, parseInteger, parseNumber, parseSlug, parseString } from '../../core/validation.ts'
import { type Engine, ENGINES, databasePath } from '../databases/engines.ts'
import { parseGitUrl } from '../git/git-url.ts'
import { parseCompose } from './compose.parser.ts'
import { parseGitRef, parseImage, parseMountPath, parseRelativePath } from './service.validation.ts'

/** Réglages propres au type de service, enregistrés tels quels. */
export type ServiceConfig = {
  port?: number
  healthPath?: string
  image?: string
  command?: string[]
  url?: string
  branch?: string
  root?: string
  mode?: string
  dockerfile?: string
  engine?: Engine
  /** Version majeure de la base, choisie à la création. */
  version?: string
  composeEnc?: string
  /** Chemin du fichier Compose dans le dépôt, quand il y est suivi. */
  composePath?: string
  /** Taille donnée aux volumes qu'il déclare. */
  volumeSizeMb?: number
  /** Mémoire mesurée dans Dokploy, pour les conteneurs sans limite écrite. */
  unitMemoryMb?: Record<string, number>
  /** Dernier manque de mémoire traité, par conteneur. */
  oomSeen?: Record<string, string>
  webUnit?: string
}

/** Un service se crée avec son nom seul : sa source se règle ensuite, avant le premier déploiement. */
export const isConfigured = (kind: string, config: ServiceConfig) =>
  kind === 'database' ||
  !!(kind === 'git' ? config.url : kind === 'image' ? config.image : config.composeEnc || config.composePath)

/** Convertit la demande de l'utilisateur en configuration contrôlée. */
export function parseServiceInput(
  kind: string,
  body: any,
  old?: Row,
  /** Variables du service, pour les `${NOM}` d'un fichier Compose. */
  variables: Record<string, string> = old?.env_enc ? JSON.parse(decrypt(old.env_enc)) : {},
): { config: ServiceConfig; cpu: number; memoryMb: number; volumes: { name: string; path: string; sizeMb: number }[] } {
  let cpu = parseNumber(body.cpu ?? Number(old?.cpu ?? 0.5), 'Processeur', 0.05, 256)
  let memoryMb = parseInteger(body.memoryMb ?? old?.memory_mb ?? 256, 'Mémoire (Mo)', 32, 1048576)
  const current = old?.config ?? {}
  const port = body.port === null ? undefined : (body.port ?? current.port)
  const web = {
    port: port === undefined ? undefined : parseInteger(port, 'Port', 1, 65535),
    healthPath: (body.healthPath ?? current.healthPath) ? parseHealthPath(body.healthPath ?? current.healthPath) : undefined,
  }
  const size = (volume: any) => volumeSize(volume?.sizeMb)
  let volumes = (Array.isArray(body.volumes) ? body.volumes : [])
    .slice(0, 20)
    .map((v: any) => ({ name: parseSlug(v?.name, 'Nom du volume'), path: parseMountPath(v?.path), sizeMb: size(v) }))
  const image = body.image ?? current.image
  const url = body.url ?? current.url
  let result: ServiceConfig
  if (kind === 'image')
    result = {
      image: image === undefined ? undefined : parseImage(image),
      command:
        Array.isArray(body.command) && body.command.length
          ? body.command
              .slice(0, 50)
              .map((value: unknown) =>
                typeof value === 'string' && value.length < 2000 && !value.includes('\0')
                  ? value
                  : badRequest('Commande invalide'),
              )
          : body.command === undefined
            ? current.command
            : undefined,
      ...web,
    }
  else if (kind === 'git')
    result = {
      url: url === undefined ? undefined : parseRepositoryUrl(url),
      branch: branchOf(body, current),
      root: parseRelativePath(body.root ?? current.root ?? '.', 'Dossier'),
      mode: parseChoice(body.mode ?? current.mode ?? 'auto', 'Mode', ['auto', 'dockerfile', 'static']),
      dockerfile: parseRelativePath(body.dockerfile ?? current.dockerfile ?? 'Dockerfile', 'Dockerfile'),
      ...web,
      port: web.port ?? ((body.mode ?? current.mode) === 'static' ? 8080 : 3000),
    }
  else if (kind === 'database') result = old ? { engine: current.engine, version: current.version } : parseEngine(body)
  else if (body.compose === undefined && !(current.composeEnc && !(body.composePath && body.composePath !== current.composePath)))
    // Pas encore de fichier, ou un autre chemin dans le dépôt : il sera lu au prochain déploiement.
    result = { healthPath: web.healthPath, unitMemoryMb: current.unitMemoryMb, ...followed(body, current) }
  else {
    const text = body.compose ?? decrypt(current.composeEnc)
    const units = parseCompose(text, {
      cpu: 0.25,
      memoryMb: 128,
      unitMemoryMb: current.unitMemoryMb,
      variables,
      repository: !!followed(body, current),
    })
    memoryMb = units.reduce((a, u) => a + u.memoryMb, 0)
    cpu = Math.max(...units.map((u) => u.cpu))
    result = {
      composeEnc: encrypt(text),
      unitMemoryMb: current.unitMemoryMb,
      webUnit: body.webUnit ? parseSlug(body.webUnit, 'Service web') : current.webUnit,
      healthPath: web.healthPath,
      // Sans fichier suivi, le dépôt ne sert qu'aux services qui ont « build: ».
      ...(followed(body, current) ??
        (units.some((u) => u.build) ? { url: parseRepositoryUrl(url), branch: branchOf(body, current) } : {})),
    }
    volumes = [...new Set(units.flatMap((u) => u.volumes.map((v) => v.name)))].map((name) => ({
      name,
      path: units.flatMap((u) => u.volumes).find((v) => v.name === name)!.path,
      sizeMb: volumeSize(body.volumeSizeMb ?? current.volumeSizeMb),
    }))
  }
  if (kind === 'database')
    volumes = old
      ? []
      : [{ name: 'data', path: databasePath(result.engine!, result.version!), sizeMb: size({ sizeMb: body.volumeSizeMb }) }]
  return { config: result, cpu, memoryMb, volumes }
}

function parseEngine(body: any): { engine: Engine; version: string } {
  const engine = parseChoice(body.engine, 'Moteur', Object.keys(ENGINES) as Engine[])
  const { versions } = ENGINES[engine]
  return { engine, version: parseChoice(String(body.version ?? versions[0]), 'Version', versions) }
}

/** La branche enregistrée ne vaut que pour son dépôt : une autre adresse repart de « main ». */
const branchOf = (body: any, current: ServiceConfig) =>
  parseGitRef(
    body.branch ??
      (body.url === undefined || !current.url || parseRepositoryUrl(body.url) === current.url ? current.branch : undefined) ??
      'main',
  )

const volumeSize = (value: unknown) => parseInteger(value ?? 1024, 'Taille du volume (Mo)', 16, 10485760)

/** Dépôt où le fichier Compose est suivi. Un `composePath` vide revient au fichier saisi. */
function followed(
  body: any,
  current: ServiceConfig,
): Pick<ServiceConfig, 'url' | 'branch' | 'composePath' | 'volumeSizeMb'> | undefined {
  const path = body.composePath ?? current.composePath
  if (!path) return undefined
  return {
    url: parseRepositoryUrl(body.url ?? current.url),
    branch: branchOf(body, current),
    composePath: parseRelativePath(path, 'Fichier Compose'),
    volumeSizeMb: volumeSize(body.volumeSizeMb ?? current.volumeSizeMb),
  }
}

export const addVolume = (db: Db, service: Row, volume: { name: string; path: string; sizeMb: number }) =>
  db.query('INSERT INTO volumes(service_id, user_id, name, mount_path, size_mb) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING', [
    service.id,
    service.user_id,
    volume.name,
    volume.path,
    volume.sizeMb,
  ])

export const parseHealthPath = (value: unknown) => {
  const path = parseString(value, 'Chemin de santé')
  return /^\/[A-Za-z0-9._~/?=&%-]*$/.test(path) ? path : badRequest('Chemin de santé invalide')
}

export const parseRepositoryUrl = (value: unknown) =>
  platformConfig.allowPrivateGit && typeof value === 'string' && /^http:\/\/host\.docker\.internal:\d+\/[\w./-]+$/.test(value)
    ? value
    : parseGitUrl(value)
