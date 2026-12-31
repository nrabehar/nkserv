import './env.ts'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { afterEach, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'

const { pool } = await import('../../src/platform/core/database.ts')
const { acceptAgent, agentEvents, askAgent, containersByServer, isServerOnline } =
  await import('../../src/platform/modules/servers/agent-hub.ts')
const { reconcileServer, recentActions } = await import('../../src/platform/modules/servers/reconciler.ts')

/** La base répond après un court délai, comme la vraie. */
let answer: (sql: string) => object[] = () => []
Object.assign(pool, {
  query: async (sql: string) => {
    await sleep(5)
    return { rows: answer(sql) }
  },
})

class FakeSocket extends EventEmitter {
  closed?: number
  sent: any[] = []
  send(data: string) {
    this.sent.push(JSON.parse(data))
  }
  close(code?: number) {
    if (this.closed) return
    this.closed = code ?? 1000
    this.emit('close')
  }
  receive(message: object) {
    this.emit('message', Buffer.from(JSON.stringify(message)))
  }
}
const sockets: FakeSocket[] = []
function connect() {
  const socket = new FakeSocket()
  sockets.push(socket)
  acceptAgent(socket)
  return socket
}
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.close()
  agentEvents.removeAllListeners()
  recentActions.clear()
})
const hello = { t: 'hello', token: 'jeton', info: {} }
const samples = { t: 'samples', samples: [{ containerId: 'c', at: 1, cpuUsec: 1 }], containers: [] }

test('les mesures envoyées juste après le jeton sont gardées', async () => {
  answer = () => [{ id: 'srv' }]
  const events: string[] = []
  agentEvents.on('online', () => events.push('online'))
  agentEvents.on('samples', () => events.push('samples'))
  const socket = connect()
  socket.receive(hello)
  socket.receive(samples)
  await sleep(30)
  assert.equal(socket.closed, undefined)
  assert.deepEqual(events, ['online', 'samples'])
})

test('un jeton refusé ne laisse passer aucune mesure', async () => {
  answer = () => []
  let received = 0
  agentEvents.on('samples', () => received++)
  const socket = connect()
  socket.receive(hello)
  socket.receive(samples)
  await sleep(30)
  assert.equal(socket.closed, 4001)
  assert.equal(received, 0)
})

test('sans jeton d’abord, ou avec trop de messages en avance, la connexion est fermée', async () => {
  answer = () => [{ id: 'srv' }]
  const silent = connect()
  silent.receive(samples)
  assert.equal(silent.closed, 4001)
  const noisy = connect()
  noisy.receive(hello)
  for (let i = 0; i < 17; i++) noisy.receive(samples)
  assert.equal(noisy.closed, 4002)
  await sleep(30)
  assert.equal(isServerOnline('srv'), false, 'une connexion fermée pendant la vérification n’est pas retenue')
})

test('une base injoignable ferme la connexion sans arrêter la plateforme', async (t) => {
  t.mock.method(console, 'error', () => {})
  answer = () => {
    throw new Error('base arrêtée')
  }
  const socket = connect()
  socket.receive(hello)
  await sleep(30)
  assert.equal(socket.closed, 1011)
})

test('une version en échec est retirée avant de relancer la version en service', async () => {
  const service = { id: 's', user_id: 'u', current_deployment: 'bon', desired: 'running', user_status: 'active', busy: 0 }
  answer = (sql) =>
    sql.includes('UPDATE servers')
      ? [{ id: 'srv' }]
      : sql.includes('FROM services s')
        ? [service]
        : [{ id: 'rate', service_id: 's' }]
  const socket = connect()
  socket.receive(hello)
  await sleep(30)
  const requests = () => socket.sent.map(({ method, params }) => ({ method, ...params }))
  const pass = async () => {
    const work = reconcileServer('srv')
    await sleep(30)
    for (const { id } of socket.sent) socket.receive({ t: 'res', id, ok: true })
    await work
  }
  const box = (deploymentId: string, state: string) => ({ id: deploymentId, serviceId: 's', deploymentId, state }) as any
  containersByServer.set('srv', [box('bon', 'exited'), box('rate', 'running')])
  await pass()
  assert.deepEqual(requests(), [{ method: 'removeDeployment', serviceId: 's', deploymentId: 'rate' }])

  socket.sent = []
  containersByServer.set('srv', [box('bon', 'exited')])
  await pass()
  assert.deepEqual(requests(), [{ method: 'setRunning', serviceId: 's', run: true, deploymentId: 'bon' }])
})

test('une ancienne version dont le retrait a été oublié est retirée', async () => {
  const service = { id: 's', user_id: 'u', current_deployment: 'bon', desired: 'running', user_status: 'active', busy: 0 }
  answer = (sql) => {
    if (sql.includes('UPDATE servers')) return [{ id: 'srv' }]
    if (sql.includes('FROM services s')) return [service]
    if (sql.includes('id = ANY')) return [{ id: 'vieux', service_id: 's', status: 'replaced' }]
    if (sql.includes('SELECT current_deployment')) return [{ current_deployment: 'bon' }]
    if (sql.includes('image_kept')) return []
    return [{ id: 'bon', user_id: 'u', server_id: 'srv', limits: {}, limit_overrides: {} }]
  }
  const socket = connect()
  socket.receive(hello)
  await sleep(30)
  const box = (deploymentId: string) => ({ id: deploymentId, serviceId: 's', deploymentId, state: 'running' }) as any
  containersByServer.set('srv', [box('bon'), box('vieux')])
  const work = reconcileServer('srv')
  await sleep(60)
  for (const { id } of socket.sent) socket.receive({ t: 'res', id, ok: true })
  await work
  assert.deepEqual(
    socket.sent.map(({ method, params }) => [method, params.keep]),
    [['finish', 'bon']],
  )
})

test('un appel en cours échoue quand l’agent est perdu', async () => {
  answer = () => [{ id: 'srv' }]
  const socket = connect()
  socket.receive(hello)
  await sleep(30)
  const call = askAgent('srv', 'deploy', {})
  socket.close()
  await assert.rejects(call, /déconnecté/)
})
