import assert from 'node:assert/strict'
import { test } from 'node:test'
import { advise } from '../../src/platform/modules/services/resource-advice.ts'

const size = { cpu: 1, memoryMb: 1024 }
const calm = { minutes: 3000, memoryPeakMb: 200, cpu: 0.1, oomKilled: false }

test('conseil : réduit après une journée de faible consommation', () => {
  const advice = advise(size, calm)!
  assert.deepEqual([advice.reason, advice.memoryMb, advice.cpu, advice.days], ['trop', 288, 0.25, 2])
})

test('conseil : ne réduit pas sur quelques heures', () => {
  assert.equal(advise(size, { ...calm, minutes: 600 }), null)
})

test('conseil : augmente la mémoire après un dépassement, sans attendre', () => {
  const advice = advise(size, { ...calm, minutes: 1, oomKilled: true })!
  assert.deepEqual([advice.reason, advice.memoryMb, advice.cpu], ['manque', 1536, 1])
})

test('conseil : augmente le processeur saturé sans réduire la mémoire', () => {
  const advice = advise(size, { ...calm, cpu: 0.97 })!
  assert.deepEqual([advice.reason, advice.memoryMb, advice.cpu], ['manque', 1024, 1.5])
})

test('conseil : se tait quand la taille convient', () => {
  assert.equal(advise(size, { ...calm, memoryPeakMb: 700, cpu: 0.6 }), null)
})
