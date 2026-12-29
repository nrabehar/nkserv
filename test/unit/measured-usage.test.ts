import assert from 'node:assert/strict'
import { test } from 'node:test'
import { measuredUsage, recordMinute } from '../../src/platform/modules/metrics/live.ts'

test('résume les minutes mesurées : pic de mémoire et processeur des 95 %', () => {
  const start = 1_000_000 * 60_000
  for (let i = 0; i < 100; i++) recordMinute('svc', i < 96 ? 0.1 : 0.9, i === 3 ? 200 : 40, start + i * 60_000)
  assert.deepEqual(measuredUsage('svc'), { minutes: 100, memoryPeakMb: 200, cpu: 0.1 })
})

test('oublie les minutes de plus d’une journée', () => {
  const start = 2_000_000 * 60_000
  recordMinute('old', 1, 900, start)
  recordMinute('old', 0.2, 50, start + 26 * 60 * 60_000)
  assert.deepEqual(measuredUsage('old'), { minutes: 1, memoryPeakMb: 50, cpu: 0.2 })
})
