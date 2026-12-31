import assert from 'node:assert/strict'
import { test } from 'node:test'
import { databaseVariable } from '../../src/shared/database-variable.ts'

test('nomme la variable selon le moteur, sans écraser une autre valeur', () => {
  assert.equal(databaseVariable('postgres', 'base', {}, 'u'), 'DATABASE_URL')
  assert.equal(databaseVariable('redis', 'cache', { DATABASE_URL: 'x' }, 'u'), 'REDIS_URL')
  assert.equal(databaseVariable('mongodb', 'docs', {}, 'u'), 'MONGODB_URI')
  assert.equal(databaseVariable('postgres', 'base-2', { DATABASE_URL: 'x' }, 'u'), 'BASE_2_URL')
  assert.equal(databaseVariable('postgres', '2base', { DATABASE_URL: 'x' }, 'u'), '_2BASE_URL')
  // Déjà reliée : la même variable, même sous un nom choisi à la main.
  assert.equal(databaseVariable('postgres', 'base', { MA_BASE: 'u', DATABASE_URL: 'x' }, 'u'), 'MA_BASE')
})
