// Adresse de la plateforme et des applications, réglable dans l'interface : elle remplace celle de l'installation.
import { resolve4 } from 'node:dns/promises'
import { config } from '../../core/config.ts'
import { decrypt, encrypt } from '../../core/crypto.ts'
import { queryMany, queryOne, transaction } from '../../core/database.ts'
import { badRequest } from '../../core/validation.ts'
import { callAgent, isServerOnline } from '../servers/agent-hub.ts'
import { LOCAL_SERVER } from '../servers/apps-domain.ts'
import { type Address, effectiveAddress, isServed, type Proxy } from './effective-address.ts'

const KEY = 'adresse'
const PROXY_KEY = 'proxy'
let saved: Address | null = null
let proxy: Proxy | null = null
/** Réglages de l'installation, repris si l'on revient en arrière. */
const INSTALLED = {
  publicUrl: config.publicUrl,
  appsDomain: config.appsDomain,
  proxyPort: config.proxyPort,
  acme: config.acme,
  proxyPlatform: config.proxyPlatform,
}

export const savedAddress = () => saved

/** Le domaine attend que le proxy tienne les ports 80 et 443, par exemple jusqu'à la bascule depuis Dokploy. */
export const addressPending = () => !!saved && !isServed(config.proxyPort)

const refresh = () => Object.assign(config, effectiveAddress(INSTALLED, saved, proxy))

function apply(address: Address) {
  saved = address
  refresh()
}

function applyProxy(next: Proxy | null) {
  proxy = next
  refresh()
}

/** Change les ports du proxy sans réinstaller : utile quand un autre proxy rend 80 et 443. `null` : ceux de l'installation. */
export async function setProxy(next: Proxy | null): Promise<void> {
  if (next)
    await queryMany(
      'INSERT INTO platform_settings(key, value_enc) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value_enc = $2',
      [PROXY_KEY, encrypt(JSON.stringify(next))],
    )
  else await queryMany('DELETE FROM platform_settings WHERE key = $1', [PROXY_KEY])
  applyProxy(next)
  await configureProxy()
}

export async function loadAddress(): Promise<void> {
  const ports = await queryOne('SELECT value_enc FROM platform_settings WHERE key = $1', [PROXY_KEY])
  if (ports) applyProxy(JSON.parse(decrypt(ports.value_enc)))
  const row = await queryOne('SELECT value_enc FROM platform_settings WHERE key = $1', [KEY])
  if (row) apply(JSON.parse(decrypt(row.value_enc)))
}

const store = (address: Address, db?: Parameters<typeof queryMany>[2]) =>
  queryMany(
    'INSERT INTO platform_settings(key, value_enc) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value_enc = $2',
    [KEY, encrypt(JSON.stringify(address))],
    db,
  )

const HOSTNAME = /^(?=.{4,200}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/

/** Sans enregistrement DNS correct, aucun certificat ne serait délivré : on le vérifie avant de changer. */
async function assertPointsHere(name: string, record: string) {
  if (!config.serverIp) return
  const found = await resolve4(name).catch(() => [] as string[])
  if (!found.includes(config.serverIp))
    badRequest(
      found.length
        ? `${record} mène à ${found.join(', ')} au lieu de ${config.serverIp}`
        : `${record} est introuvable : créez l'enregistrement, puis attendez quelques minutes`,
    )
}

export async function saveAddress(input: { domain?: unknown; appsDomain?: unknown; email?: unknown }): Promise<void> {
  const clean = (value: unknown): string =>
    String(value ?? '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\/|^\*\.|\/.*$/g, '')
  const domain: string = clean(input.domain)
  const appsDomain = clean(input.appsDomain)
  const email = String(input.email ?? '').trim()
  if (!HOSTNAME.test(domain)) badRequest("Domaine de l'interface invalide")
  if (!HOSTNAME.test(appsDomain)) badRequest('Domaine des applications invalide')
  if (domain === appsDomain || domain.endsWith(`.${appsDomain}`))
    badRequest("L'interface ne doit pas être sous le domaine des applications")
  if (!/^[^\s@=]+@[^\s@=]+\.[^\s@=]+$/.test(email)) badRequest('Adresse e-mail invalide')
  await assertPointsHere(domain, domain)
  await assertPointsHere(`essai-nkserv.${appsDomain}`, `*.${appsDomain}`)

  const before = config.appsDomain
  const address: Address = { domain, appsDomain, email, closeDirect: saved?.closeDirect ?? false }
  await transaction(async (db) => {
    // Les adresses fournies suivent le nouveau domaine ; les domaines des utilisateurs ne bougent pas.
    await db.query(
      "UPDATE domains SET hostname = left(hostname, -length($1)) || $2 WHERE platform AND right(hostname, length($1) + 1) = '.' || $1",
      [before, appsDomain],
    )
    await store(address, db)
  })
  apply(address)
  await configureProxy()
}

export async function setDirectAccess(closed: boolean): Promise<void> {
  const address = saved
  if (!address) return badRequest('Réglez d’abord un domaine')
  await store({ ...address, closeDirect: closed })
  saved = { ...address, closeDirect: closed }
}

/** Le proxy du serveur local a besoin de l'adresse e-mail pour demander les certificats. */
export async function configureProxy(): Promise<void> {
  const server = await queryOne('SELECT id FROM servers WHERE name = $1', [LOCAL_SERVER])
  if (!server || !isServerOnline(server.id)) return
  const acmeEmail = saved?.email ?? proxy?.email
  await callAgent(server.id, 'configureProxy', { acmeEmail, port: config.proxyPort }).done
}
