import assert from 'node:assert/strict'
import { test } from 'node:test'
import { retirable } from '../../src/agent/runtime/retire.ts'

const box = (Id: string, deployment: string, Created: number) => ({ Id, Created, Labels: { 'nkserv.deployment': deployment } })

test('le retrait épargne un déploiement lancé après la version gardée', () => {
  const containers = [box('ancien', 'a', 100), box('garde', 'b', 200), box('suivant', 'c', 203)]
  assert.deepEqual(
    retirable(containers, 'b').map((c) => c.Id),
    ['ancien'],
  )
  // Version gardée introuvable : on ne retire rien plutôt que tout.
  assert.deepEqual(retirable(containers, 'absente'), [])
})
