import assert from 'node:assert/strict'
import { test } from 'node:test'
import { linksBetween } from '../../src/platform/modules/services/service-links.ts'

const service = (name: string, env: Record<string, string> = {}, more = {}) => ({
  id: name,
  name,
  environmentId: 'e',
  env,
  ...more,
})
const uses = (env: Record<string, string>, more = {}) =>
  linksBetween([service('site', env, more), service('base'), service('api')]).get('site')

test('les variables d’un service disent lesquels il utilise', () => {
  assert.deepEqual(uses({ DATABASE_URL: 'postgres://u:p@base:5432/x', API: 'http://api/v1' }), ['base', 'api'])
  assert.deepEqual(uses({ DB_HOST: 'base', CACHE: 'api:6379' }), ['base', 'api'])
})

test('un nom qui apparaît par hasard ne crée pas de lien', () => {
  assert.deepEqual(uses({ PGDATABASE: 'base', URL: 'https://exemple.org/api/base', NOTE: 'la base api' }), [])
  assert.deepEqual(uses({ URL: 'http://base-2:80', AUTRE: 'http://ma-base:80' }), [])
})

test('un fichier Compose est lu, et un autre environnement ignoré', () => {
  assert.deepEqual(
    uses({}, { compose: 'services:\n  web:\n    environment:\n      - DB_HOST=base\n      API_URL: "http://api:80"\n' }),
    ['base', 'api'],
  )
  const other = linksBetween([service('site', { DB_HOST: 'base' }), service('base', {}, { environmentId: 'f' })])
  assert.deepEqual(other.get('site'), [])
})
