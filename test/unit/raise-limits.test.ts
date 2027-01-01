import assert from 'node:assert/strict'
import { test } from 'node:test'
import { raiseOverrides } from '../../src/platform/modules/quotas/raise-limits.ts'
import type { Limits } from '../../src/shared/types.ts'

const plan = (buildMemoryMb: number) => ({ buildMemoryMb, services: 20 }) as Limits

test('une limite trop basse est relevée, une offre suffisante est suivie', () => {
  assert.deepEqual(raiseOverrides(plan(1024), {}, {}, { buildMemoryMb: 4096, services: 5 }), { buildMemoryMb: 4096 })
  assert.deepEqual(raiseOverrides(plan(8192), {}, {}, { buildMemoryMb: 4096 }), {})
})

test('une offre agrandie n’est plus cachée par un relèvement précédent', () => {
  assert.deepEqual(raiseOverrides(plan(8192), {}, { buildMemoryMb: 2048 }, { buildMemoryMb: 4096 }), {})
})

test('une valeur plus haute choisie à la main est gardée', () => {
  assert.deepEqual(raiseOverrides(plan(1024), {}, { buildMemoryMb: 6144 }, { buildMemoryMb: 4096 }), { buildMemoryMb: 6144 })
})

test('une limite réglée avant la reprise reste propre au compte', () => {
  const before = { buildMemoryMb: 512 }
  assert.deepEqual(raiseOverrides(plan(8192), before, before, { buildMemoryMb: 4096 }), { buildMemoryMb: 4096 })
})
