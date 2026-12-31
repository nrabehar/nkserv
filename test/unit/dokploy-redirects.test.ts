import './env.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { convertRedirects } from '../../cli/dokploy/redirects.ts'

const { parseRedirects } = await import('../../src/platform/modules/domains/redirects.ts')

const convert = (regex: string, replacement: string, hosts = ['exemple.org']) => {
  const { redirects, left } = convertRedirects([{ regex, replacement, permanent: true }], hosts)
  assert.equal(redirects.length + left.length, 1)
  // Tout ce qui est traduit doit être accepté par la plateforme.
  parseRedirects(redirects)
  return redirects[0] && `${redirects[0].from} ${redirects[0].to}`
}

test('les chemins simples sont traduits', () => {
  assert.equal(convert('^https?://exemple\\.org/ancien$', 'https://exemple.org/nouveau'), '/ancien /nouveau')
  assert.equal(convert('^https?://exemple.org/a.html$', 'https://autre.org/a'), '/a.html https://autre.org/a')
  assert.equal(convert('^https?://exemple\\.org/blog/(.*)', 'https://blog.org/${1}'), '/blog/* https://blog.org/*')
  assert.equal(convert('^https?://([^/]+)/v1/(.*)$', 'https://${1}/v2/$2', ['a.org', 'b.org']), '/v1/* /v2/*')
  assert.equal(convert('^(https?)://(.*)/v1/(.*)', '${1}://${2}/v2/${3}'), '/v1/* /v2/*')
  assert.equal(convert('^https?://exemple.org/vieux/.*$', 'https://exemple.org/'), '/vieux/* /')
})

test('le reste est laissé à la main', () => {
  assert.equal(convert('^https?://www\\.(.+)', 'https://${1}'), undefined)
  assert.equal(convert('^https?://exemple.org/(a|b)$', 'https://exemple.org/c'), undefined)
  assert.equal(convert('^https?://exemple.org/a', 'https://exemple.org/c'), undefined)
  assert.equal(convert('^https?://autre.org/a$', 'https://exemple.org/c'), undefined)
  assert.equal(convert('^https?://exemple.org/a$', 'https://exemple.org/c', ['exemple.org', 'b.org']), undefined)
  assert.equal(convert('^http://exemple.org/a$', 'https://exemple.org/a'), undefined)
  assert.equal(convert('^https?://exemple.org/a/(.*)', 'https://b.org/x${1}'), undefined)
  assert.equal(convert('n’importe quoi', 'x'), undefined)
})

test('un même chemin n’est repris qu’une fois', () => {
  const entry = { regex: '^https?://exemple.org/a$', replacement: 'https://b.org/' }
  assert.equal(convertRedirects([entry, entry], ['exemple.org']).left.length, 1)
})
