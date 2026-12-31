import './env.ts'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import type { Limits } from '../../src/shared/types.ts'

process.env.NKSERV_AGENT_TOKEN = 'essai'
const { AppCaps } = await import('../../src/agent/runtime/user-caps.ts')

const directory = await mkdtemp(join(tmpdir(), 'nkserv-'))
after(() => rm(directory, { recursive: true }))
const limits = (memoryMb: number) => ({ cpu: 1, memoryMb, pids: 100 }) as Limits

test('le plafond est reposé, et garde la marge d’une bascule en cours', async () => {
  const written: number[] = []
  const caps = new AppCaps(
    async (_kind, _user, cap) => {
      written.push(cap.memoryMb)
      return 'groupe'
    },
    join(directory, 'a.json'),
  )
  await caps.reapply('u')
  assert.deepEqual(written, [], 'rien à reposer avant de connaître les limites')
  await caps.apply('u', limits(1000))
  await caps.apply('u', limits(1000), 256)
  // Reconnexion pendant la bascule : la marge ne doit pas disparaître.
  await caps.apply('u', limits(2000))
  await caps.apply('u', limits(2000), 0)
  await caps.reapply('u')
  assert.deepEqual(written, [1000, 1256, 2256, 2000, 2000])
  await caps.saved()
})

test('les plafonds sont repris au démarrage de l’agent, sans la marge', async () => {
  const file = join(directory, 'etat', 'plafonds.json')
  const first = new AppCaps(async () => 'groupe', file)
  await first.restore()
  await first.apply('u', limits(1000), 256)
  await first.apply('v', limits(500))
  await first.saved()
  const written: [string, number][] = []
  const second = new AppCaps(async (_kind, user, cap) => {
    written.push([user, cap.memoryMb])
    return 'groupe'
  }, file)
  await second.restore()
  assert.deepEqual(written, [
    ['u', 1000],
    ['v', 500],
  ])
})
