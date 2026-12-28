import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { docker } from '../support/environment.ts'
import type { Stack } from '../support/stack.ts'
import { waitFor } from '../support/wait.ts'

export function databaseScenario(stack: Stack) {
  test('sauvegarde et restaure une base PostgreSQL', async () => {
    const { id, deployment } = await stack.createService({
      kind: 'database',
      engine: 'postgres',
      name: 'base',
      memoryMb: 256,
      cpu: 0.5,
      volumeSizeMb: 512,
    })
    await stack.waitForLive(id, deployment)
    const container = docker('ps', '-q', '--filter', `label=nkserv.service=${id}`)
    const sql = (query: string) => docker('exec', container, 'psql', '-U', 'postgres', '-d', 'app', '-Atc', query)
    // PostgreSQL redémarre une fois après sa première initialisation.
    for (const pause of [2000, 0]) {
      await waitFor('postgres', async () => sql('SELECT 1') === '1')
      await sleep(pause)
    }
    sql('CREATE TABLE t(x int)')
    sql('INSERT INTO t VALUES (42)')
    const backup = await stack.demo.expect('POST', `/api/services/${id}/backups`, {})
    sql('DELETE FROM t')
    await stack.demo.expect('POST', `/api/backups/${backup.id}/restore`, {})
    assert.equal(sql('SELECT x FROM t'), '42')
    assert.equal((await stack.demo.request('DELETE', `/api/services/${id}`)).status, 409, 'confirmation exigée')
    await stack.remove(id)
  })
}
