import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ApiClient } from '../support/api-client.ts'
import { ADMIN, DEMO, docker, passwords } from '../support/environment.ts'
import { REPOSITORY_URL } from '../support/git-server.ts'
import type { Stack } from '../support/stack.ts'
import { waitFor } from '../support/wait.ts'

// Guillemets, apostrophe et « $ » : la valeur doit arriver telle quelle dans le build.
const VALUE = `l'été "public" $HOME ; fin`
const container = (serviceId: string) => docker('ps', '-q', '--filter', `label=nkserv.service=${serviceId}`)

/** Limite de connexion, accès rétabli, variables au build, sorties réseau. */
export function securityScenario(stack: Stack) {
  let serviceId = ''

  test('limite les essais même en changeant la casse de l’adresse', async () => {
    const attempt = (email: string) => new ApiClient().request('POST', '/api/login', { email, password: 'faux' })
    const name = `inconnu-${Date.now()}`
    for (let i = 0; i < 10; i++) assert.equal((await attempt(`${i % 2 ? name.toUpperCase() : name}@nkserv.test`)).status, 401)
    assert.equal((await attempt(`${name}@NKSERV.test`)).status, 429)
  })

  test('les limites d’un compte suivent son offre, et l’administrateur les y ramène', async () => {
    const { plans } = await stack.admin.expect('GET', '/api/admin')
    const [first, second] = plans
    const account = { email: `limites-${Date.now()}@example.com`, password: 'un-mot-de-passe-long', planId: first.id }
    const { id } = await stack.admin.expect('POST', '/api/admin/users', account)
    const path = `/api/admin/users/${id}`
    const read = async () => (await stack.admin.expect('GET', '/api/admin')).users.find((user: any) => user.id === id)
    try {
      await stack.admin.expect('PATCH', path, { overrides: { memoryMb: first.limits.memoryMb + 1000 } })
      assert.equal((await read()).limits.memoryMb, first.limits.memoryMb + 1000)
      assert.deepEqual(await stack.admin.expect('POST', '/api/admin/limits/reset', { ids: [id] }), { reset: [id], kept: [] })
      assert.deepEqual([(await read()).overrides, (await read()).limits], [{}, first.limits])

      await stack.admin.expect('PATCH', path, { overrides: { services: 99 } })
      await stack.admin.expect('PATCH', path, { planId: second.id })
      assert.deepEqual([(await read()).overrides, (await read()).limits], [{}, second.limits], 'une autre offre, ses limites')
      assert.equal((await stack.demo.request('POST', '/api/admin/limits/reset', {})).status, 403)
    } finally {
      await stack.admin.expect('DELETE', path)
    }
  })

  test('l’administrateur rend l’accès à un compte et ferme ses sessions', async () => {
    const path = `/api/admin/users/${stack.demoId}/access`
    const login = (password: string) => new ApiClient().request('POST', '/api/login', { email: DEMO, password })
    assert.equal((await stack.demo.request('POST', path, { disableTotp: true })).status, 403)
    assert.equal((await stack.admin.request('POST', path, { password: 'court' })).status, 400)
    try {
      await stack.admin.expect('POST', path, { password: 'provisoire-pour-le-test' })
      assert.equal((await stack.demo.request('GET', '/api/me')).status, 401, 'ancienne session fermée')
      assert.equal((await login(passwords[DEMO]!)).status, 401)
      assert.equal((await login('provisoire-pour-le-test')).status, 200)
    } finally {
      await stack.admin.expect('POST', path, { password: passwords[DEMO] })
      await stack.demo.expect('POST', '/api/login', { email: DEMO, password: passwords[DEMO] })
    }
  })

  test('l’administrateur gère un autre compte sans toucher à son accès', async () => {
    assert.equal((await stack.demo.request('POST', `/api/admin/users/${stack.demoId}/act`, {})).status, 403)
    const { id: adminId } = await stack.admin.expect('GET', '/api/me')
    await stack.admin.expect('POST', `/api/admin/users/${stack.demoId}/act`, {})
    try {
      const me = await stack.admin.expect('GET', '/api/me')
      assert.deepEqual([me.id, me.role, me.actor], [stack.demoId, 'user', ADMIN])
      const project = await stack.admin.expect('POST', '/api/projects', { name: 'par-admin' })
      assert.ok((await stack.demo.expect('GET', '/api/projects')).some((entry: any) => entry.id === project.id))
      await stack.admin.expect('DELETE', `/api/projects/${project.id}`)
      for (const [method, path] of [
        ['GET', '/api/sessions'],
        ['POST', '/api/tokens'],
        ['POST', '/api/%61ccount/totp'],
        ['GET', '/api/admin'],
      ] as const)
        assert.equal((await stack.admin.request(method, path, method === 'POST' ? {} : undefined)).status, 403, path)
      const entry = (await stack.demo.expect('GET', '/api/audit')).find((line: any) => line.action === 'admin.compte.gerer')
      assert.equal(entry.email, ADMIN, 'la personne voit qui a géré son compte')
    } finally {
      await stack.admin.expect('POST', '/api/acting/stop', {})
    }
    assert.equal((await stack.admin.expect('GET', '/api/me')).id, adminId)
    const services = await stack.admin.expect('GET', `/api/admin/users/${stack.demoId}/services`)
    assert.ok(Array.isArray(services))
  })

  test('transmet les variables à un Dockerfile', async () => {
    stack.git.commit({
      Dockerfile:
        'FROM busybox:stable\nARG CLE\nRUN mkdir /www && printf %s "$CLE" > /www/index.html\nCMD ["httpd","-f","-p","3000","-h","/www"]\n',
    })
    const created = await stack.createService({
      kind: 'git',
      name: 'arg',
      url: REPOSITORY_URL,
      branch: 'main',
      port: 3000,
      memoryMb: 64,
      cpu: 0.25,
      env: { CLE: VALUE },
    })
    serviceId = created.id
    await stack.waitForLive(serviceId, created.deployment)
    const host = (await stack.service(serviceId)).domains[0].hostname
    await waitFor('site', async () => (await stack.visit(host)).body === VALUE)
  })

  test('coupe le réseau privé, laisse le projet joignable', async () => {
    const target = 'nk-e2e-prive'
    docker('run', '-d', '--rm', '--name', target, 'busybox:stable', 'httpd', '-f', '-p', '80', '-h', '/etc')
    try {
      const address = docker('inspect', '-f', '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}', target)
      const reach = (from: string[], url: string) =>
        docker(...from, 'sh', '-c', `wget -q -T 4 -O /dev/null ${url} && echo oui || echo non`)
      const app = ['exec', container(serviceId)]
      const witness = ['run', '--rm', 'busybox:stable']
      assert.equal(reach(witness, `http://${address}/hostname`), 'oui', 'témoin : la cible répond')
      assert.equal(reach(app, `http://${address}/hostname`), 'non')
      assert.equal(reach(app, 'http://arg:3000/'), 'oui', 'même projet')
    } finally {
      docker('rm', '-f', target)
    }
  })

  test('construit une application Node avec ses variables, sans les laisser dans l’image', async () => {
    const build = `require('fs').writeFileSync('out.txt', process.env.PUBLIC_MSG)`
    const serve = `require('http').createServer((q, r) => r.end(require('fs').readFileSync('out.txt'))).listen(process.env.PORT)`
    stack.git.commit({
      'package.json': JSON.stringify({ scripts: { build: 'node build.js', start: 'node server.js' } }),
      'build.js': build,
      'server.js': serve,
    })
    const created = await stack.createService({
      kind: 'git',
      name: 'node',
      url: REPOSITORY_URL,
      branch: 'main',
      // Aucun fichier de ce nom : le type est alors détecté d'après package.json.
      dockerfile: 'Dockerfile.absent',
      port: 3000,
      memoryMb: 128,
      cpu: 0.25,
      env: { PUBLIC_MSG: VALUE },
    })
    // L’image Node est retéléchargée à chaque construction : long sur une connexion lente.
    await stack.waitForEnd(created.id, created.deployment, 900_000)
    await stack.waitForLive(created.id, created.deployment)
    const host = (await stack.service(created.id)).domains[0].hostname
    await waitFor('site', async () => (await stack.visit(host)).body === VALUE)
    const image = docker('inspect', '-f', '{{.Image}}', container(created.id))
    assert.ok(!docker('history', '--no-trunc', image).includes('public'), 'valeur absente de l’historique')
    await stack.remove(created.id)
    await stack.remove(serviceId)
  })
}
