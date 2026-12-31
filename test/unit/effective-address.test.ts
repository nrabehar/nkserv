import assert from 'node:assert/strict'
import { test } from 'node:test'
import { effectiveAddress } from '../../src/platform/modules/settings/effective-address.ts'

const beside = {
  publicUrl: 'http://1.2.3.4:3080',
  appsDomain: '1.2.3.4.sslip.io',
  proxyPort: 8880,
  acme: false,
  proxyPlatform: true,
}
const address = { domain: 'nkserv.example.com', appsDomain: 'apps.example.com', email: 'a@example.com', closeDirect: false }

test('à côté de Dokploy, le domaine attend la bascule et l’adresse IP reste celle de l’interface', () => {
  const before = effectiveAddress(beside, address, null)
  assert.equal(before.publicUrl, 'http://1.2.3.4:3080')
  assert.equal(before.acme, false)
  assert.equal(before.appsDomain, 'apps.example.com')

  const after = effectiveAddress(beside, address, { port: 80, email: 'a@example.com' })
  assert.equal(after.publicUrl, 'https://nkserv.example.com')
  assert.equal(after.acme, true)

  assert.deepEqual(effectiveAddress(beside, address, null), before, 'le retour à Dokploy rend l’adresse IP')
})

test('sur une installation ordinaire, le domaine sert tout de suite', () => {
  const now = effectiveAddress({ ...beside, proxyPort: 80 }, address, null)
  assert.equal(now.publicUrl, 'https://nkserv.example.com')
  assert.equal(now.acme, true)
})
