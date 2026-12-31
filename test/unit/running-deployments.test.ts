import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type DeployEvent, RunningDeployments } from '../../src/agent/runtime/running-deployments.ts'

test('redemandé après une coupure, un déploiement en cours est rejoint', async () => {
  const running = new RunningDeployments<string>()
  const finish = Promise.withResolvers<string>()
  let launches = 0
  let report: (event: DeployEvent) => void = () => {}
  const work = (_signal: AbortSignal, emit: (event: DeployEvent) => void) => {
    launches++
    report = emit
    return finish.promise
  }
  const before: DeployEvent[] = []
  const after: DeployEvent[] = []
  const first = running.start('d', (event) => before.push(event), work)
  report({ phase: 'deploying' })
  const second = running.start('d', (event) => after.push(event), work)
  report({ log: 'suite' })
  finish.resolve('fini')
  assert.deepEqual([await first, await second], ['fini', 'fini'])
  assert.equal(launches, 1)
  assert.deepEqual(before, [{ phase: 'deploying' }])
  assert.deepEqual(after, [{ phase: 'deploying' }, { log: 'suite' }], 'l’étape en cours est rappelée')
  await running.start('d', () => {}, work)
  assert.equal(launches, 2, 'une fois fini, il peut être relancé')
})

test('l’annulation interrompt le travail et libère l’identifiant', async () => {
  const running = new RunningDeployments<void>()
  const work = (signal: AbortSignal) =>
    new Promise<void>((_ok, ko) => signal.addEventListener('abort', () => ko(signal.reason as Error)))
  const done = running.start('d', () => {}, work)
  running.cancel('inconnu')
  running.cancel('d')
  await assert.rejects(done, /Annulé/)
  await running.start(
    'd',
    () => {},
    async () => {},
  )
})
