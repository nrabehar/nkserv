// Détecte les nouvelles versions et demande leur installation. La plateforme n'a pas le droit de se remplacer :
// elle dépose une demande, et un service du système (deploy/update.sh) fait le travail avec ses propres réglages.
import { existsSync, readFileSync } from 'node:fs'
import { rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { config } from '../../core/config.ts'
import { decrypt, encrypt } from '../../core/crypto.ts'
import { queryMany, queryOne } from '../../core/database.ts'
import { VERSION } from '../../core/version.ts'
import { badRequest } from '../../core/validation.ts'
import { parseTags } from '../git/ref-advertisement.ts'
import { readRefs } from '../git/remote-branches.ts'
import { notify } from '../notifications/notifications.service.ts'
import { newestRelease } from './versions.ts'

export type Progress = { state: 'demandée' | 'en cours' | 'réussie' | 'échouée'; version: string; message?: string; at?: string }

let latest: string | null = null
let checkedAt: string | null = null
let failure: string | null = null

const TOKEN_KEY = 'jeton-mises-a-jour'
let hasToken = !!config.updates.token

/** Le jeton saisi dans l'interface l'emporte sur celui de l'installation. */
async function repositoryToken(): Promise<string | undefined> {
  const stored = await queryOne('SELECT value_enc FROM platform_settings WHERE key = $1', [TOKEN_KEY])
  const token = stored ? decrypt(stored.value_enc) : config.updates.token
  hasToken = !!token
  return token
}

export async function saveRepositoryToken(value: unknown): Promise<void> {
  const token = String(value ?? '').trim()
  if (token && !/^[A-Za-z0-9_-]{20,255}$/.test(token)) badRequest('Jeton illisible : copiez-le en entier')
  if (token)
    await queryMany(
      'INSERT INTO platform_settings(key, value_enc) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value_enc = $2',
      [TOKEN_KEY, encrypt(token)],
    )
  else await queryMany('DELETE FROM platform_settings WHERE key = $1', [TOKEN_KEY])
  await checkForUpdate()
}

export async function checkForUpdate(): Promise<void> {
  const { url } = config.updates
  try {
    const token = await repositoryToken()
    latest = newestRelease(parseTags(await readRefs(url, token, false, true)), VERSION)
    failure = null
  } catch (error) {
    failure = (error as Error).message
  }
  checkedAt = new Date().toISOString()
  if (!latest) return
  for (const admin of await queryMany("SELECT id FROM users WHERE role = 'admin' AND status = 'active'"))
    await notify(admin.id, `mise-a-jour:${latest}`, `nkserv ${latest.replace(/^v/, '')} est disponible.`)
}

const requestFile = () => config.updates.requestDir && join(config.updates.requestDir, 'update-request')

function progress(): Progress | null {
  const request = requestFile()
  if (request && existsSync(request)) return { state: 'demandée', version: readFileSync(request, 'utf8').split('\n')[0]! }
  const { statusFile } = config.updates
  if (!statusFile) return null
  try {
    return JSON.parse(readFileSync(statusFile, 'utf8'))
  } catch {
    return null
  }
}

export const updateState = () => ({
  current: VERSION,
  // Sans identifiants éventuels : seulement de quoi reconnaître le dépôt.
  source: config.updates.url.replace(/^https?:\/\/([^@/]*@)?/, '').replace(/\.git$/, ''),
  canApply: !!config.updates.requestDir,
  hasToken,
  available: !!latest,
  latest,
  checkedAt,
  error: failure,
  progress: progress(),
})

export async function requestUpdate(version: unknown): Promise<void> {
  const file = requestFile()
  if (!file) badRequest('Cette installation ne peut pas se mettre à jour depuis l’interface')
  // Seule la version détectée par la plateforme peut être demandée.
  if (!latest || version !== latest) badRequest('Cette version n’est plus proposée : vérifiez à nouveau')
  if (['demandée', 'en cours'].includes(progress()?.state ?? '')) badRequest('Une mise à jour est déjà en cours')
  // Écrit à côté puis renommé : le service qui surveille ne lit jamais un fichier incomplet.
  // Deuxième ligne : de quoi lire le dépôt. L'adresse, elle, reste celle que root a réglée.
  await writeFile(`${file}.tmp`, `${latest}\n${(await repositoryToken()) ?? ''}\n`, { mode: 0o600 })
  await rename(`${file}.tmp`, file!)
}
