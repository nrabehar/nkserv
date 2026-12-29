import assert from 'node:assert/strict'
import { test } from 'node:test'
import './env.ts'

const { buildProxyConfig } = await import('../../src/platform/modules/domains/proxy-config.ts')
const { replicate } = await import('../../src/platform/modules/deployments/replicate.ts')
const { authHeader, dockerConfig, registryHost } = await import('../../src/agent/runtime/registry.ts')

const row = {
  id: 'd1',
  service_id: 's1',
  hostname: 'autre.exemple',
  deployment: '0123456789abcdef',
  web: { unit: 'web', port: 80, replicas: 2 },
}

test('proxy : chaque instance reçoit du trafic', () => {
  const servers = buildProxyConfig([row]).http!.services['s-s1'].loadBalancer.servers
  assert.deepEqual(
    servers.map((server: any) => server.url),
    ['http://nk-0123456789abc-web:80', 'http://nk-0123456789abc-web-2:80'],
  )
})

test('proxy : les autres adresses redirigent vers la principale', () => {
  const { http } = buildProxyConfig([{ ...row, main: 'principal.exemple' }])
  assert.deepEqual(http!.routers['d-d1'].middlewares, ['m-d1'])
  const { regex, replacement } = http!.middlewares['m-d1'].redirectRegex
  const moved = 'http://autre.exemple:8088/page?x=1'.replace(new RegExp(regex), replacement.replace(/\$\{(\d)\}/g, '$$$1'))
  assert.equal(moved, 'http://principal.exemple:8088/page?x=1')
})

test('proxy : la maintenance remplace le site', () => {
  const { http } = buildProxyConfig([{ ...row, maintenance: true, maintenanceUrl: 'http://plateforme:4000' }])
  assert.equal(http!.routers['d-d1'].service, 'maintenance')
  assert.equal(http!.services.maintenance.loadBalancer.servers[0].url, 'http://plateforme:4000')
})

test('instances : mêmes réglages, noms distincts, un seul nom joignable', () => {
  const unit = { name: 'api', image: 'x', cpu: 1, memoryMb: 64, volumes: [], dependsOn: [] }
  const plan = replicate({ units: [unit], web: { unit: 'api', port: 80, path: '/' } }, 3)
  assert.deepEqual(
    plan.units.map((entry) => [entry.name, entry.alias]),
    [
      ['api', 'api'],
      ['api-2', 'api'],
      ['api-3', 'api'],
    ],
  )
  // Revenir à une version qui en avait plus suit le réglage actuel.
  assert.equal(replicate(plan, 1).units.length, 1)
})

test('registre privé : identifiants donnés au seul registre de l’image', () => {
  assert.equal(registryHost('nginx:1'), 'docker.io')
  assert.equal(registryHost('equipe/app'), 'docker.io')
  assert.equal(registryHost('ghcr.io/equipe/app:1'), 'ghcr.io')
  assert.equal(registryHost('localhost:5000/app'), 'localhost:5000')
  const registries = [{ server: 'ghcr.io', username: 'a', password: 'b' }]
  assert.deepEqual(authHeader('nginx', registries), {})
  const header = authHeader('ghcr.io/equipe/app', registries)['x-registry-auth']!
  assert.equal(JSON.parse(Buffer.from(header, 'base64url').toString()).serveraddress, 'ghcr.io')
  assert.deepEqual(JSON.parse(dockerConfig(registries)).auths['ghcr.io'], { auth: Buffer.from('a:b').toString('base64') })
})

test('proxy : l’interface est publiée sans les chemins internes', () => {
  const { http } = buildProxyConfig([], 'http://plateforme:4000')
  assert.match(http!.routers.platform.rule, /^Host\(`[^`]+`\) && \(!PathPrefix\(`\/internal`\) \|\| /)
  assert.match(http!.routers.platform.rule, /PathPrefix\(`\/internal\/traefik`\)/)
  assert.equal(http!.services.platform.loadBalancer.servers[0].url, 'http://plateforme:4000')
})

test('proxy : un chemin vise un autre conteneur et un autre port', () => {
  const route = { ...row, id: 'd2', unit: 'api', port: 3000, path: '/api', strip_path: true, internal_path: '/v1' }
  const { http } = buildProxyConfig([row, route])
  assert.equal(http!.routers['d-d2'].rule, 'Host(`autre.exemple`) && (Path(`/api`) || PathPrefix(`/api/`))')
  assert.equal(http!.routers['d-d2'].service, 's-d2')
  assert.deepEqual(http!.services['s-d2'].loadBalancer.servers, [{ url: 'http://nk-0123456789abc-api:3000' }])
  assert.deepEqual(http!.routers['d-d2'].middlewares, ['p-d2', 'i-d2'])
  assert.equal(http!.services['s-s1'].loadBalancer.servers.length, 2)
})

test('proxy : sans port connu, aucune route', () => assert.deepEqual(buildProxyConfig([{ ...row, web: null }]), {}))
