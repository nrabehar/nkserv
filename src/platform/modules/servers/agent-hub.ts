import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { type ContainerState, type Msg, type Sample } from '../../../shared/types.ts'
import { sha256 } from '../../core/crypto.ts'
import { pool, queryOne } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { recordLive } from '../metrics/live.ts'

type Socket = {
  send(data: string): void
  close(code?: number, reason?: string): void
  on(eventName: string, listener: (...args: any[]) => void): unknown
}

type Call = { ok: (value: any) => void; ko: (error: Error) => void; event?: (data: any) => void }

type Agent = { ws: Socket; calls: Map<string, Call> }

export class AgentLost extends HttpError {
  constructor() {
    super(503, 'Serveur déconnecté')
  }
}

const agents = new Map<string, Agent>()

export const agentEvents = new EventEmitter<{ samples: [string, Sample[]]; online: [string]; containers: [string] }>()

export const containersByServer = new Map<string, ContainerState[]>()

export const latestSamples = new Map<string, Sample & Rates>()
type Rates = { cpu: number; netIn: number; netOut: number; diskReadRate: number; diskWriteRate: number }
/** Débit entre deux lectures d'un compteur cumulé, en octets par seconde. */
const perSecond = (now: number, before: number | undefined, elapsedUsec: number) =>
  before !== undefined && elapsedUsec > 0 && now >= before ? (now - before) / (elapsedUsec / 1e6) : 0
const STORE_MS = 4_500
/** Messages gardés pendant la vérification du jeton. */
const MAX_EARLY = 16
const storedAt = new Map<string, number>()

// dernière mesure par conteneur
export const isServerOnline = (serverId: string) => agents.has(serverId)

export function acceptAgent(ws: Socket) {
  let serverId = ''
  let agent: Agent | undefined
  // L'agent envoie ses mesures juste après son jeton, sans attendre de réponse.
  let early: Buffer[] | undefined
  let closed = false
  const kill = setTimeout(() => ws.close(4001, 'identification attendue'), 5000)
  const receive = async (raw: Buffer) => {
    if (!agent && early) {
      if (early.length >= MAX_EARLY) ws.close(4002, 'trop de messages')
      else early.push(raw)
      return
    }
    let message: Msg
    try {
      message = JSON.parse(raw.toString())
    } catch {
      return ws.close(4002, 'message invalide')
    }
    if (!agent) {
      if (message.t !== 'hello' || typeof message.token !== 'string') return ws.close(4001, 'refusé')
      early = []
      const server = await queryOne(
        'UPDATE servers SET info = $2, last_seen = now() WHERE token_hash = $1 AND enabled RETURNING id',
        [sha256(message.token), JSON.stringify(message.info)],
      )
      clearTimeout(kill)
      if (closed) return
      if (!server) return ws.close(4001, 'refusé')
      serverId = server.id
      agent = { ws, calls: new Map() }
      const old = agents.get(serverId)
      agents.set(serverId, agent)
      old?.ws.close(4000, 'remplacé')
      agentEvents.emit('online', serverId)
      for (const waiting of early) await receive(waiting)
      return
    }
    if (message.t === 'res') {
      const call = agent.calls.get(message.id)
      agent.calls.delete(message.id)
      if (message.ok) call?.ok(message.value)
      else call?.ko(new HttpError(502, message.error ?? 'Erreur du serveur'))
    } else if (message.t === 'event') agent.calls.get(message.id)?.event?.(message.data)
    else if (message.t === 'samples') {
      for (const sample of message.samples) {
        const previous = latestSamples.get(sample.containerId)
        const elapsedUsec = previous ? (sample.at - previous.at) * 1000 : 0
        latestSamples.set(sample.containerId, {
          ...sample,
          cpu:
            previous && elapsedUsec > 0 && sample.cpuUsec >= previous.cpuUsec
              ? (sample.cpuUsec - previous.cpuUsec) / elapsedUsec
              : 0,
          netIn: perSecond(sample.rxBytes, previous?.rxBytes, elapsedUsec),
          netOut: perSecond(sample.txBytes, previous?.txBytes, elapsedUsec),
          diskReadRate: perSecond(sample.diskRead, previous?.diskRead, elapsedUsec),
          diskWriteRate: perSecond(sample.diskWrite, previous?.diskWrite, elapsedUsec),
        })
      }
      // Une mesure complète liste les conteneurs ; la dernière mesure avant un retrait ne les liste pas.
      if (message.containers.length) recordLive(message.samples.map((sample) => latestSamples.get(sample.containerId)!))
      // La courbe en direct reçoit chaque mesure ; la base n'est sollicitée que toutes les quelques secondes.
      // Les compteurs sont cumulés : rien n'est perdu entre deux écritures.
      const full = message.containers.length > 0 || !message.samples.length
      const due = Date.now() - (storedAt.get(serverId) ?? 0) >= STORE_MS
      // La dernière mesure d'un conteneur avant son retrait est toujours enregistrée.
      if (due || !message.containers.length) agentEvents.emit('samples', serverId, message.samples)
      if (full) containersByServer.set(serverId, message.containers)
      if (full && due) {
        storedAt.set(serverId, Date.now())
        agentEvents.emit('containers', serverId)
        void pool.query('UPDATE servers SET last_seen = now() WHERE id = $1', [serverId]).catch(() => {})
        const alive = new Set([...containersByServer.values()].flat().map((c) => c.id))
        for (const id of latestSamples.keys()) if (!alive.has(id)) latestSamples.delete(id)
      }
    }
  }
  ws.on('error', () => {})
  ws.on('message', (raw: Buffer) => {
    // Base injoignable : l'agent se reconnectera.
    receive(raw).catch((error) => {
      console.error('agent :', error.message)
      ws.close(1011, 'erreur interne')
    })
  })
  ws.on('close', () => {
    closed = true
    clearTimeout(kill)
    if (!agent) return
    if (agents.get(serverId) === agent) {
      agents.delete(serverId)
      containersByServer.delete(serverId)
      storedAt.delete(serverId)
    }
    for (const call of agent.calls.values()) call.ko(new AgentLost())
  })
}

export function callAgent<T = any>(
  serverId: string,
  method: string,
  params: unknown,
  event?: (data: any) => void,
): { id: string; done: Promise<T>; input(data: unknown): void } {
  const id = randomUUID()
  const agent = agents.get(serverId)
  if (!agent) return { id, done: Promise.reject(new AgentLost()), input() {} }
  const done = new Promise<T>((ok, ko) => agent.calls.set(id, { ok, ko, event }))
  agent.ws.send(JSON.stringify({ t: 'req', id, method, params } satisfies Msg))
  return { id, done, input: (data) => agent.ws.send(JSON.stringify({ t: 'input', id, data } satisfies Msg)) }
}

export const askAgent = <T = any>(serverId: string, method: string, params: unknown) =>
  callAgent<T>(serverId, method, params).done
