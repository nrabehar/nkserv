import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { test } from 'node:test'
import './env.ts'
const { decrypt, encrypt } = await import('../../src/platform/core/crypto.ts')
const { hashPassword, verifyPassword } = await import('../../src/platform/modules/auth/password.ts')
const { checkTotp, totp } = await import('../../src/platform/modules/auth/totp.ts')
const { isPrivateAddress } = await import('../../src/shared/addresses.ts')
const { parseGitUrl } = await import('../../src/platform/modules/git/git-url.ts')
const { parseHostname } = await import('../../src/platform/modules/domains/hostname.ts')
const { parseGitRef, parseImage, parseRelativePath } = await import('../../src/platform/modules/services/service.validation.ts')
const { verifyHook } = await import('../../src/platform/modules/git/webhook-signature.ts')
const { pickNext } = await import('../../src/platform/modules/deployments/fair-scheduler.ts')
const { counterDelta } = await import('../../src/platform/modules/billing/usage.ts')
const { checkImageArchive } = await import('../../src/agent/build/image-archive.ts')
const { buildProxyConfig } = await import('../../src/platform/modules/domains/proxy-config.ts')

test('chiffrement : aller-retour, altération détectée', () => {
  const e = encrypt('secret é')
  assert.equal(decrypt(e), 'secret é')
  assert.notEqual(e, encrypt('secret é'))
  const p = e.split('.')
  p[3] = Buffer.from('x' + Buffer.from(p[3]!, 'base64').toString('latin1').slice(1), 'latin1').toString('base64')
  assert.throws(() => decrypt(p.join('.')))
})
test('TOTP : vecteurs RFC 6238, pas de réutilisation', () => {
  const s = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
  assert.equal(totp(s, 1), '287082')
  assert.equal(totp(s, Math.floor(1111111109 / 30)), '081804')
  assert.equal(checkTotp(s, '287082', 0, 59_000), 1)
  assert.equal(checkTotp(s, '287082', 1, 59_000), null)
})
test('mot de passe', async () => {
  const h = await hashPassword('abc')
  assert.ok(await verifyPassword('abc', h))
  assert.ok(!(await verifyPassword('abd', h)))
})
test('webhooks : signatures valides et falsifiées', () => {
  const b = Buffer.from('{"a":1}'),
    k = 'clé',
    hex = createHmac('sha256', k).update(b).digest('hex'),
    ts = '1000'
  assert.equal(verifyHook({ 'x-hub-signature-256': 'sha256=' + hex, 'x-github-event': 'push' }, b, k)?.event, 'push')
  assert.equal(verifyHook({ 'x-hub-signature-256': 'sha256=' + hex }, Buffer.from('{"a":2}'), k), null)
  assert.equal(verifyHook({ 'x-gitea-signature': hex }, b, k)?.provider, 'gitea')
  const sig = 'v1,' + createHmac('sha256', k).update('id.1000.{"a":1}').digest('base64'),
    h = { 'webhook-signature': sig, 'webhook-id': 'id', 'webhook-timestamp': ts, 'x-gitlab-event': 'Push Hook' }
  assert.equal(verifyHook(h, b, k, 1000_000)?.event, 'push')
  assert.equal(verifyHook(h, b, k, 2000_000), null)
  assert.equal(verifyHook({ 'x-gitlab-token': 'faux' }, b, k), null)
  assert.equal(verifyHook({}, b, k), null)
})
test('adresses internes refusées', () => {
  for (const i of [
    '127.0.0.1',
    '10.1.2.3',
    '172.17.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    'fd00::1',
    'fe80::1',
    '64:ff9b::a00:1',
    '2002:7f00:1::',
  ])
    assert.ok(isPrivateAddress(i), i)
  for (const i of ['140.82.121.4', '2606:50c0:8000::153']) assert.ok(!isPrivateAddress(i), i)
})
test('entrées hostiles refusées', () => {
  for (const i of ['-x', 'a b', 'a;id', '$(id)', 'nkserv/x:1', 'docker.io/nkserv/x', 'A']) assert.throws(() => parseImage(i))
  for (const i of ['nginx', 'ghcr.io/a/b-c:1.2', 'localhost:5000/x', 'a/b@sha256:' + 'a'.repeat(64)])
    assert.equal(parseImage(i), i)
  for (const i of ['--upload-pack=id', 'a..b', 'a b', '-b']) assert.throws(() => parseGitRef(i))
  for (const i of ['http://x.fr/a', 'file:///etc', 'ext::sh', 'https://u:p@x.fr/a', 'ssh://x/a'])
    assert.throws(() => parseGitUrl(i))
  for (const i of ['../x', '/etc', '-f']) assert.throws(() => parseRelativePath(i, 'x'))
  for (const i of ['a`b.fr', 'x', 'a.b`)||Host(`c', 'a..fr']) assert.throws(() => parseHostname(i))
})
const L = { concurrentBuilds: 1 },
  d = (id: string, u: string, o = {}) => ({
    id,
    user_id: u,
    service_id: id,
    server_id: 's',
    needs_build: true,
    user_status: 'active',
    limits: L,
    limit_overrides: {},
    created_at: new Date(1000 + Number(id)),
    last_start: 0,
    ...o,
  })
test('file équitable', () => {
  const on = () => true
  assert.equal(pickNext([d('2', 'a'), d('3', 'a'), d('4', 'b')], [d('1', 'a')], 2, on)?.id, '4', 'a occupe déjà sa place')
  assert.equal(pickNext([d('2', 'a')], [d('1', 'a')], 5, on), undefined, 'limite par utilisateur')
  assert.equal(pickNext([d('2', 'b')], [d('1', 'a')], 1, on), undefined, 'limite du serveur')
  assert.equal(
    pickNext([d('2', 'a', { last_start: 9 }), d('3', 'b', { last_start: 1 })], [], 2, on)?.id,
    '3',
    'servi il y a le plus longtemps',
  )
  assert.equal(pickNext([d('2', 'a', { user_status: 'suspended' })], [], 2, on), undefined)
  assert.equal(
    pickNext([d('2', 'a')], [], 2, () => false),
    undefined,
    'serveur hors ligne',
  )
})
test('compteur redémarré', () => {
  assert.equal(counterDelta(100, 150), 50)
  assert.equal(counterDelta(100, 30), 30)
})
test('archive d’image : seul le nom attendu passe', () => {
  const m = (tags: string[]) => ({ 'manifest.json': [{ RepoTags: tags }] })
  checkImageArchive(m(['nkserv/a:1']), 'nkserv/a:1')
  for (const x of [
    m(['postgres:18']),
    m(['nkserv/a:1', 'postgres:18']),
    {},
    { 'manifest.json': [{ RepoTags: ['nkserv/a:1'] }, { RepoTags: ['x'] }] },
  ])
    assert.throws(() => checkImageArchive(x, 'nkserv/a:1'))
  assert.throws(() =>
    checkImageArchive(
      {
        ...m(['nkserv/a:1']),
        'index.json': { manifests: [{ annotations: { 'io.containerd.image.name': 'docker.io/library/postgres:18' } }] },
      },
      'nkserv/a:1',
    ),
  )
})
test('proxy : configuration vide sans domaine', () => assert.deepEqual(buildProxyConfig([]), {}))
