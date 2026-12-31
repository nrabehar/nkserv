#!/usr/bin/env node
// Ligne de commande nkserv. Elle utilise un jeton d'API créé dans la page Compte.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'

const FILE = join(homedir(), '.config', 'nkserv.json')
const USAGE = `nkserv <commande>

  login <adresse> <jeton>     enregistre l'accès
  projects                    projets et services
  deploy <projet/service>     lance un déploiement et suit son journal
  start|stop|restart <projet/service>
  logs <projet/service>       journaux en direct
  env <projet/service> [NOM=valeur ...]
                              affiche les noms des variables, ou en ajoute
  dokploy                     reprend les projets d'un serveur Dokploy, sans le modifier
                              (DOKPLOY_URL et DOKPLOY_TOKEN : adresse et clé d'API)
      --projet <nom>          un seul projet
      --appliquer             crée les projets ; sans elle, simple aperçu
      --donnees               copie aussi bases et volumes (sur le serveur Dokploy)
      --ecraser               remplace les données des services déjà repris

Variables d'environnement : NKSERV_URL et NKSERV_TOKEN remplacent « login ».`

type Service = { id: string; name: string; state: string }
type Project = { name: string; services: Service[] }

function settings(): { url: string; token: string } {
  if (process.env.NKSERV_URL && process.env.NKSERV_TOKEN) return { url: process.env.NKSERV_URL, token: process.env.NKSERV_TOKEN }
  try {
    return JSON.parse(readFileSync(FILE, 'utf8'))
  } catch {
    throw new Error('Non connecté : lancer « nkserv login <adresse> <jeton> »')
  }
}

async function request(path: string, method = 'GET', body?: unknown): Promise<Response> {
  const { url, token } = settings()
  const response = await fetch(url.replace(/\/$/, '') + '/api' + path, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) {
    const answer = (await response.json().catch(() => ({}))) as { error?: string }
    throw new Error(answer.error ?? `Erreur ${response.status}`)
  }
  return response
}
const get = async <T>(path: string) => (await request(path)).json() as Promise<T>

async function findService(address = ''): Promise<Service> {
  const [project, name] = address.split('/')
  const found = (await get<Project[]>('/projects')).find((p) => p.name === project)?.services.find((s) => s.name === name)
  if (!found) throw new Error(`Service introuvable : ${address || '(projet/service attendu)'}`)
  return found
}

/** Flux d'événements du serveur : une ligne de journal par message. */
async function follow(path: string): Promise<void> {
  const decoder = new TextDecoder()
  let pending = ''
  for await (const chunk of (await request(path)).body!) {
    pending += decoder.decode(chunk, { stream: true })
    const events = pending.split('\n\n')
    pending = events.pop()!
    for (const event of events) {
      if (event.startsWith('event: end')) return
      const data = event.split('\n').find((line) => line.startsWith('data: '))
      if (!data) continue
      const value = JSON.parse(data.slice(6))
      console.log(typeof value === 'string' ? value : (value.line ?? ''))
    }
  }
}

const commands: Record<string, (args: string[]) => Promise<void>> = {
  async login([url, token]) {
    if (!url || !token) throw new Error(USAGE)
    mkdirSync(join(homedir(), '.config'), { recursive: true })
    writeFileSync(FILE, JSON.stringify({ url, token }), { mode: 0o600 })
    await get('/me')
    console.log('Connecté.')
  },
  async projects() {
    for (const project of await get<Project[]>('/projects'))
      for (const service of project.services) console.log(`${project.name}/${service.name}\t${service.state}`)
  },
  async deploy([address]) {
    const service = await findService(address)
    const { id } = (await (await request(`/services/${service.id}/deploy`, 'POST', {})).json()) as { id: string }
    await follow(`/deployments/${id}/logs`)
    const { deployments } = await get<{ deployments: { id: string; status: string }[] }>(`/services/${service.id}`)
    const status = deployments.find((d) => d.id === id)?.status
    if (status === 'failed' || status === 'canceled') process.exitCode = 1
  },
  async logs([address]) {
    await follow(`/services/${(await findService(address)).id}/logs`)
  },
  async env([address, ...pairs]) {
    const service = await findService(address)
    const { env } = await get<{ env: Record<string, string> }>(`/services/${service.id}`)
    // Les valeurs ne sont jamais affichées : elles finiraient dans l'historique du terminal.
    if (!pairs.length) return console.log(Object.keys(env).join('\n'))
    for (const pair of pairs) {
      const at = pair.indexOf('=')
      if (at < 1) throw new Error(`NOM=valeur attendu : ${pair}`)
      env[pair.slice(0, at)] = pair.slice(at + 1)
    }
    await request(`/services/${service.id}`, 'PATCH', { env })
    console.log('Enregistré. Redéployez pour appliquer.')
  },
}
commands.dokploy = async () => {
  const { DOKPLOY_URL: url, DOKPLOY_TOKEN: token } = process.env
  if (!url || !token) throw new Error('DOKPLOY_URL et DOKPLOY_TOKEN attendus')
  const apply = values.appliquer === true
  const options = { apply, data: values.donnees === true, overwrite: values.ecraser === true, project: values.projet as string }
  // Chargé ici seulement : les autres commandes n'en ont pas besoin.
  const { migrate } = await import('./dokploy/migrate.ts').catch((error) => {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
    throw new Error('Dépendances absentes : lancer « npm ci --omit=dev » dans le dossier de nkserv')
  })
  if (await migrate({ url, token }, apply ? settings() : undefined, options)) process.exitCode = 1
}
for (const action of ['start', 'stop', 'restart'])
  commands[action] = async ([address]) => {
    await request(`/services/${(await findService(address)).id}/${action}`, 'POST', {})
    console.log('Fait.')
  }

const { positionals, values } = parseArgs({
  allowPositionals: true,
  strict: false,
  options: {
    projet: { type: 'string' },
    appliquer: { type: 'boolean' },
    donnees: { type: 'boolean' },
    ecraser: { type: 'boolean' },
  },
})
const [name = '', ...args] = positionals
try {
  if (!Object.hasOwn(commands, name)) console.log(USAGE)
  else await commands[name]!(args)
} catch (error) {
  console.error((error as Error).message)
  process.exitCode = 1
}
