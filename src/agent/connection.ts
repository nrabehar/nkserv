// Connexion sortante vers la plateforme : l'agent n'ouvre aucun port.
import type { Msg, Sample } from '../shared/types.ts'
import { agentConfig } from './config.ts'

const MAX_PENDING = 5000
type Handler = (id: string, method: string, params: any) => Promise<unknown>
type Hooks = { handle: Handler; input: (id: string, data: unknown) => void; opened: () => void; closed: () => void }

let socket: WebSocket | undefined
let pending: Sample[] = [] // mesures gardées pendant une coupure, pour ne pas perdre d'usage

export function send(message: Msg): boolean {
  if (socket?.readyState !== WebSocket.OPEN) return false
  socket.send(JSON.stringify(message))
  return true
}

export function sendSamples(message: Extract<Msg, { t: 'samples' }>) {
  if (!send(message)) pending = [...pending, ...message.samples].slice(-MAX_PENDING)
}

export function connect(info: Record<string, unknown>, hooks: Hooks, delay = 1000) {
  const ws = new WebSocket(agentConfig.url)
  let nextDelay = Math.min(delay * 2, 30_000)
  socket = ws
  ws.onopen = () => {
    nextDelay = 1000
    send({ t: 'hello', token: agentConfig.token, info })
    if (pending.length && send({ t: 'samples', samples: pending, containers: [] })) pending = []
    hooks.opened()
  }
  ws.onmessage = (event) => {
    const message = JSON.parse(String(event.data)) as Msg
    if (message.t === 'req') void answer(message.id, hooks.handle(message.id, message.method, message.params))
    else if (message.t === 'input') hooks.input(message.id, message.data)
  }
  ws.onerror = () => {} // toujours suivi de onclose, qui relance la connexion
  ws.onclose = () => {
    hooks.closed()
    setTimeout(() => connect(info, hooks, nextDelay), delay)
  }
}

async function answer(id: string, work: Promise<unknown>) {
  try {
    send({ t: 'res', id, ok: true, value: await work })
  } catch (error) {
    send({ t: 'res', id, ok: false, error: String((error as Error)?.message ?? error).slice(0, 1000) })
  }
}
