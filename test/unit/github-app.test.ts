import assert from 'node:assert/strict'
import { createVerify, generateKeyPairSync } from 'node:crypto'
import { test } from 'node:test'
import { appJwt, appManifest, reachableFromInternet } from '../../src/platform/modules/git/github-manifest.ts'

test('le webhook n’est demandé que pour une adresse joignable depuis Internet', () => {
  for (const address of ['https://paas.exemple.mg', 'https://8.8.8.8', 'http://vps.exemple.org:4000'])
    assert.equal(reachableFromInternet(address), true, address)
  for (const address of [
    'http://localhost:4000',
    'http://127.0.0.1:4000',
    'http://192.168.1.10',
    'http://nk.local',
    'http://[::1]',
  ])
    assert.equal(reachableFromInternet(address), false, address)

  const local = appManifest('http://localhost:4000', 'nkserv-local')
  assert.deepEqual(local.default_events, [])
  assert.equal('hook_attributes' in local, false)
  const online = appManifest('https://paas.exemple.mg', 'x'.repeat(50))
  assert.deepEqual(online.default_events, ['push', 'pull_request'])
  assert.equal(online.hook_attributes!.url, 'https://paas.exemple.mg/hooks/github')
  assert.equal(online.name.length, 34)
  assert.equal(online.default_permissions.contents, 'read')
})

test('le jeton d’application est signé, daté et borné à dix minutes', () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  })
  const [header, payload, signature] = appJwt('Iv1.abc', privateKey, 1_800_000_000_000).split('.')
  assert.ok(createVerify('RSA-SHA256').update(`${header}.${payload}`).verify(publicKey, signature!, 'base64url'))
  const claims = JSON.parse(Buffer.from(payload!, 'base64url').toString())
  assert.deepEqual(claims, { iat: 1_799_999_940, exp: 1_800_000_540, iss: 'Iv1.abc' })
})
