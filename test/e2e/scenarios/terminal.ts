import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BASE_URL, ORIGIN } from '../support/environment.ts'
import type { Stack } from '../support/stack.ts'

export function terminalScenario(stack: Stack) {
  /** Ouvre un terminal, exécute une commande et renvoie ce qui s'est affiché. */
  const runInTerminal = (ticket: string, origin = ORIGIN) =>
    new Promise<string>((resolve) => {
      const headers = { origin, cookie: stack.demo.cookie }
      const socket = new (WebSocket as any)(`${BASE_URL.replace('http', 'ws')}/terminal`, { headers })
      let output = ''
      socket.onopen = () => {
        socket.send(JSON.stringify({ ticket, cols: 80, rows: 24 }))
        setTimeout(() => {
          if (socket.readyState === 1) socket.send(JSON.stringify({ data: btoa('echo $((40+2))ok; exit\n') }))
        }, 1500)
      }
      socket.onmessage = (event: any) => (output += Buffer.from(event.data, 'base64'))
      socket.onclose = (event: any) => resolve(output || `fermé ${event.code}`)
      socket.onerror = () => {}
    })

  test('ouvre un terminal avec un ticket à usage unique', async () => {
    const { id, deployment } = await stack.createService({
      kind: 'image',
      name: 'boite',
      image: 'alpine:3',
      command: ['sleep', '100000'],
      memoryMb: 32,
      cpu: 0.1,
    })
    await stack.waitForLive(id, deployment)
    const newTicket = async () => (await stack.demo.expect('POST', `/api/services/${id}/terminal`, {})).ticket
    const ticket = await newTicket()
    assert.match(await runInTerminal(ticket), /42ok/)
    assert.equal(await runInTerminal(ticket), 'fermé 4001')
    assert.equal(await runInTerminal(await newTicket(), 'https://pirate.test'), 'fermé 4003')
    await stack.remove(id)
  })
}
