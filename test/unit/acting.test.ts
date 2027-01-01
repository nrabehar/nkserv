import './env.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isPersonal } from '../../src/platform/modules/auth/acting.ts'

const { nextMemory } = await import('../../src/platform/modules/services/raise-memory.ts')
const { isLooping } = await import('../../src/platform/modules/services/service.view.ts')

test('gérer un compte n’ouvre ni son mot de passe, ni ses appareils, ni ses jetons', () => {
  for (const path of ['/api/account/password', '/api/account/totp/disable', '/api/sessions/:id', '/api/tokens'])
    assert.ok(isPersonal(path), path)
  for (const path of ['/api/services/:id/deploy', '/api/projects', '/api/audit', '/api/acting/stop'])
    assert.ok(!isPersonal(path), path)
})

test('la mémoire double, sans dépasser l’offre ni 4 Go', () => {
  assert.equal(nextMemory(256, 10_000), 512)
  assert.equal(nextMemory(256, 100), 356)
  assert.equal(nextMemory(256, 0), undefined)
  assert.equal(nextMemory(256, -500), undefined)
  assert.equal(nextMemory(3000, 10_000), 4096)
  assert.equal(nextMemory(4096, 10_000), undefined)
})

test('relancé sans cesse, un conteneur n’est pas « en marche »', () => {
  assert.ok(isLooping({ restarts: 164, uptimeSec: 9 }))
  assert.ok(!isLooping({ restarts: 5, uptimeSec: 3600 }), 'stable depuis')
  assert.ok(!isLooping({ restarts: 1, uptimeSec: 2 }), 'sa base n’était pas prête')
})
