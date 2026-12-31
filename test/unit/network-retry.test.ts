import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isNetworkFailure, retryNetwork } from '../../src/agent/network-retry.ts'

const RESET = 'read tcp 172.22.0.2:44834->3.218.170.244:443: read: connection reset by peer'
const { signal } = new AbortController()

async function attempts(failures: string[]) {
  let count = 0
  const lines: string[] = []
  const run = async () => {
    const failure = failures[count++]
    if (failure) throw new Error(failure)
    return 'image'
  }
  const result = await retryNetwork(run, (line) => lines.push(line), signal, [1, 1]).catch((error: Error) => error.message)
  return { result, count, said: lines.length }
}

test('reconnaît une coupure, pas un refus', () => {
  assert.ok(isNetworkFailure(RESET))
  assert.ok(!isNetworkFailure('manifest unknown'))
  assert.ok(!isNetworkFailure('toomanyrequests: You have reached your pull rate limit'))
  assert.ok(!isNetworkFailure('Image refusée : plus de 20 Mo'))
})

test('recommence après une coupure, deux fois au plus', async () => {
  assert.deepEqual(await attempts([RESET]), { result: 'image', count: 2, said: 1 })
  assert.deepEqual(await attempts([RESET, RESET, RESET]), { result: RESET, count: 3, said: 2 })
})

test('un refus sort au premier essai', async () => {
  assert.deepEqual(await attempts(['manifest unknown']), { result: 'manifest unknown', count: 1, said: 0 })
})

test('une annulation arrête les essais', async () => {
  const controller = new AbortController()
  const run = async () => {
    controller.abort(new Error('Annulé'))
    throw new Error(RESET)
  }
  await assert.rejects(
    retryNetwork(run, () => {}, controller.signal, [1, 1]),
    { message: RESET },
  )
})
