import './env.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Limits } from '../../src/shared/types.ts'

process.env.NKSERV_AGENT_TOKEN = 'essai'
const { AppCaps } = await import('../../src/agent/runtime/user-caps.ts')

test('le plafond est reposé, et garde la marge d’une bascule en cours', async () => {
  const written: number[] = []
  const caps = new AppCaps(async (_kind, _user, cap) => {
    written.push(cap.memoryMb)
    return 'groupe'
  })
  const limits = (memoryMb: number) => ({ cpu: 1, memoryMb, pids: 100 }) as Limits
  await caps.reapply('u')
  assert.deepEqual(written, [], 'rien à reposer avant de connaître les limites')
  await caps.apply('u', limits(1000))
  await caps.apply('u', limits(1000), 256)
  // Reconnexion pendant la bascule : la marge ne doit pas disparaître.
  await caps.apply('u', limits(2000))
  await caps.apply('u', limits(2000), 0)
  await caps.reapply('u')
  assert.deepEqual(written, [1000, 1256, 2256, 2000, 2000])
})
