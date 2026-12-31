import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { Readable } from 'node:stream'
import { after, before, test } from 'node:test'
import { guardedFetch, publicFetch } from '../../src/shared/public-fetch.ts'
import { isDirectAccess } from '../../src/platform/modules/settings/direct-access.ts'

let calls = 0
const server = http.createServer((request, response) => {
  calls++
  let body = ''
  request.on('data', (chunk) => (body += chunk))
  request.on('end', () => {
    if (request.url === '/vide') return response.writeHead(204).end()
    if (request.url === '/ailleurs') return response.writeHead(302, { location: 'http://169.254.169.254/' }).end()
    response.writeHead(200, { 'x-essai': 'oui' }).end(`${request.method} ${request.headers['content-length'] ?? ''} ${body}`)
  })
})
let port = 0
before(async () => {
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  port = (server.address() as AddressInfo).port
})
after(() => server.close())
const allowAll = () => false

test('un nom qui mène au réseau interne est refusé à la connexion', async () => {
  // « localhost » joue le nom dont la réponse DNS a changé après la première vérification.
  for (const host of ['localhost', '127.0.0.1', '[::1]', '169.254.169.254'])
    await assert.rejects(guardedFetch(`http://${host}:${port}/`), /interne refusée/, host)
  assert.equal(calls, 0)
  await assert.rejects(publicFetch(`http://localhost:${port}/`), /https/)
})

test('la réponse, le corps envoyé et les redirections se comportent comme avec fetch', async () => {
  const base = `http://localhost:${port}`
  const text = await guardedFetch(base, { method: 'POST', body: 'été' }, allowAll)
  assert.equal(text.headers.get('x-essai'), 'oui')
  assert.equal(await text.text(), 'POST 5 été')
  const headers = { 'content-length': '4' }
  const file = await guardedFetch(
    base,
    { method: 'PUT', headers, body: Readable.from([Buffer.from('ab'), Buffer.from('cd')]) },
    allowAll,
  )
  assert.equal(await file.text(), 'PUT 4 abcd')
  assert.equal((await guardedFetch(`${base}/vide`, { method: 'DELETE' }, allowAll)).status, 204)
  const moved = await guardedFetch(`${base}/ailleurs`, {}, allowAll)
  assert.equal(moved.status, 302)
  assert.equal(moved.headers.get('location'), 'http://169.254.169.254/')
})

test('un délai dépassé interrompt l’appel', async () => {
  await assert.rejects(guardedFetch(`http://localhost:${port}`, { signal: AbortSignal.abort() }, allowAll))
})

test('accès par adresse IP fermé : l’en-tête Host ne suffit pas', () => {
  const domain = 'nkserv.exemple.org'
  const direct = (host: string, remote: string, url = '/') => isDirectAccess({ url, host, remote }, domain)
  assert.equal(direct(domain, '172.18.0.2'), false, 'par Traefik')
  assert.equal(direct(domain, '::ffff:172.18.0.2'), false)
  assert.equal(direct(domain, '203.0.113.9'), true, 'Host falsifié depuis internet')
  assert.equal(direct('203.0.113.1:3000', '172.18.0.2'), true)
  assert.equal(direct('203.0.113.1:3000', '203.0.113.9', '/hooks/x'), false)
})
