import './env.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const { parseRedirects, redirectMiddleware } = await import('../../src/platform/modules/domains/redirects.ts')
const { buildProxyConfig } = await import('../../src/platform/modules/domains/proxy-config.ts')

/** Ce que ferait Traefik : remplacement seulement si l'expression correspond. */
function follow(from: string, to: string, address: string) {
  const { regex, replacement } = redirectMiddleware(parseRedirects([{ from, to }])[0]!).redirectRegex
  const match = new RegExp(regex).exec(address)
  return match && replacement.replace(/\$\{(\d)\}/g, (_, index) => match[Number(index)] ?? '')
}
const site = 'https://exemple.org'

test('un chemin mène à sa destination, avec ses paramètres', () => {
  assert.equal(follow('/contact.html', '/contact', `${site}/contact.html`), `${site}/contact`)
  assert.equal(follow('/contact.html', '/contact', `${site}/contact.html?a=1`), `${site}/contact?a=1`)
  assert.equal(follow('/contact.html', '/contact', `${site}/contactxhtml`), null)
  assert.equal(follow('/a', '/b', `${site}/a/c`), null)
  assert.equal(follow('/a', '/b?x=1', `${site}/a?y=2`), `${site}/b?x=1`)
  assert.equal(follow('/', '/fr', `${site}/`), `${site}/fr`)
  assert.equal(follow('/', '/fr', `${site}/autre`), null)
})

test('« /* » garde la suite du chemin', () => {
  assert.equal(follow('/blog/*', 'https://blog.org/*', `${site}/blog/2026/a?p=2`), 'https://blog.org/2026/a?p=2')
  assert.equal(follow('/blog/*', '/journal', `${site}/blog/x`), `${site}/journal`)
  assert.equal(follow('/blog/*', '/journal/*', `${site}/blogue`), null)
  assert.equal(follow('/*', 'https://nouveau.org/*', `${site}/x/y`), 'https://nouveau.org/x/y')
})

test('refuse les boucles et ce qui toucherait au proxy', () => {
  const refused = [
    ['/a', '/a'],
    ['/a/', '/a'],
    ['/a/*', '/a/b'],
    ['/*', '/x'],
    ['/a', '//mechant.org'],
    ['/a', 'javascript:alert(1)'],
    ['/a', '/b/*'],
    ['/a(.*)', '/b'],
    ['/a', '/${1}'],
    ['a', '/b'],
  ]
  for (const [from, to] of refused) assert.throws(() => parseRedirects([{ from, to }]), { status: 400 }, `${from} ${to}`)
  assert.throws(
    () =>
      parseRedirects([
        { from: '/a', to: '/b' },
        { from: '/a', to: '/c' },
      ]),
    /deux fois/,
  )
})

test('les redirections passent avant le mot de passe du site', () => {
  const row = {
    id: 'd',
    service_id: 's',
    service_name: 'web',
    hostname: 'a.org',
    deployment: '0123456789abcdef',
    web: { unit: 'web', port: 80 },
    password: 'un-mot-de-passe',
    redirects: [{ from: '/a', to: '/b', permanent: true }],
  }
  assert.deepEqual(buildProxyConfig([row]).http!.routers['d-d'].middlewares, ['rd-s-0', 'a-s'])
})
