import assert from 'node:assert/strict'
import { test } from 'node:test'
import { detectOutages, type Outage } from '../../src/platform/modules/notifications/outage.ts'

const service = (up: boolean, restarts = 0) => ({ id: 's', name: 'web', userId: 'u', up, restarts })

test('alerte après un délai, puis au retour, une seule fois chacune', () => {
  const states = new Map<string, Outage>()
  const at = (now: number, up: boolean) => detectOutages(states, [service(up)], now, 60).map((event) => event.kind)
  assert.deepEqual(at(0, false), [])
  assert.deepEqual(at(60, false), ['down'])
  assert.deepEqual(at(90, false), [])
  assert.deepEqual(at(100, true), [])
  assert.deepEqual(at(130, false), [], 'un retour bref ne compte pas')
  assert.deepEqual(at(140, true), [])
  assert.deepEqual(at(200, true), ['up'])
})

test('une boucle de redémarrage est une panne, même vue « en marche »', () => {
  const states = new Map<string, Outage>()
  detectOutages(states, [service(false, 1)], 0, 60)
  assert.deepEqual(
    detectOutages(states, [service(true, 3)], 60, 60).map((event) => event.kind),
    ['down'],
  )
})

test('une coupure courte n’alerte pas', () => {
  const states = new Map<string, Outage>()
  detectOutages(states, [service(false)], 0, 60)
  detectOutages(states, [service(true)], 10, 60)
  assert.deepEqual(detectOutages(states, [service(true)], 70, 60), [])
  assert.equal(states.size, 0)
})
