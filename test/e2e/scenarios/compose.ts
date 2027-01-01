import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { test } from 'node:test'
import pg from 'pg'
import { docker, RUN_ID } from '../support/environment.ts'
import { REPOSITORY_URL } from '../support/git-server.ts'
import { ApiClient } from '../support/api-client.ts'
import type { Stack } from '../support/stack.ts'
import { waitFor } from '../support/wait.ts'

const COMPOSE = `services:
  front:
    image: traefik/whoami:latest
    ports: ["8080:80"]
    depends_on: [cache]
    mem_limit: 64m
  cache:
    image: alpine:3
    command: ["sleep", "100000"]
    mem_limit: 32m
    volumes: ["d:/data"]
volumes:
  d:
`

const FOLLOWED = `
x-base: &base { mem_limit: 64m }
services:
  web:
    <<: *base
    image: \${IMAGE:-nginxinc/nginx-unprivileged:1.30-alpine}
    container_name: ignore
    ports: ["8080:8080"]
    secrets: [cle]
    volumes: ["../conf:/etc/nginx/conf.d:ro"]
secrets:
  cle: { file: cle.txt }
`
const nginx = (text: string) => `server { listen 8080; location / { return 200 '${text}'; } }\n`

/** Ce que la reprise de Dokploy enregistre : la mémoire mesurée, pour un conteneur sans limite écrite. */
async function setMeasuredMemory(serviceId: string, units: Record<string, number>) {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  await db.query("UPDATE services SET config = config || jsonb_build_object('unitMemoryMb', $2::jsonb) WHERE id = $1", [
    serviceId,
    JSON.stringify(units),
  ])
  await db.end()
}

export function composeScenario(stack: Stack) {
  test('déploie un fichier Compose à deux services', async () => {
    const { id, deployment } = await stack.createService({ kind: 'compose', name: 'pile', compose: COMPOSE, volumeSizeMb: 64 })
    await stack.waitForLive(id, deployment)
    const { domains } = await stack.service(id)
    await waitFor('front', async () => (await stack.visit(domains[0].hostname)).status === 200)
    const cache = docker('ps', '-q', '--filter', `label=nkserv.service=${id}`, '--filter', 'label=nkserv.unit=cache')
    const answer = docker('exec', cache, 'wget', '-qO-', 'http://front')
    assert.match(answer, /Hostname/, 'les services se joignent par leur nom')
    await stack.remove(id)
  })

  test('suit un fichier Compose dans un dépôt, avec les fichiers qu’il monte', async () => {
    stack.git.branch('pile', {
      'deploy/compose.yml': FOLLOWED,
      'deploy/cle.txt': 'secret-du-depot',
      'conf/default.conf': nginx('depot-1'),
    })
    const source = { url: REPOSITORY_URL, branch: 'pile', composePath: 'deploy/compose.yml' }
    const { id, deployment } = await stack.createService({ kind: 'compose', name: 'suivie', ...source })
    await stack.waitForLive(id, deployment)
    // Le conteneur à publier n'est connu qu'une fois le fichier lu.
    await stack.demo.expect('POST', `/api/services/${id}/domains`, { generate: true })
    const { domains, hook } = await stack.service(id)
    const shows = (text: string) => waitFor(text, async () => (await stack.visit(domains[0].hostname)).body.trim() === text)
    await shows('depot-1')
    const container = docker('ps', '-q', '--filter', `label=nkserv.service=${id}`)
    assert.equal(docker('exec', container, 'cat', '/run/secrets/cle'), 'secret-du-depot')
    assert.match(await stack.deploymentLog(deployment), /sans effet ici.*container_name/)

    // Un push relit le dépôt : la forge reçoit sa réponse sans attendre.
    const commit = stack.git.update('pile', { 'conf/default.conf': nginx('depot-2') })
    const body = JSON.stringify({ ref: 'refs/heads/pile', after: commit })
    const pushed = await new ApiClient().request('POST', `/hooks/${id}`, body, {
      'x-hub-signature-256': 'sha256=' + createHmac('sha256', hook.secret).update(body).digest('hex'),
      'x-github-event': 'push',
      'x-github-delivery': `pile-${RUN_ID}`,
    })
    assert.deepEqual([pushed.status, pushed.body], [202, { reading: true }])
    await shows('depot-2')

    // Un fichier saisi dans l'interface remplace celui du dépôt.
    const files = [{ unit: 'web', path: '/etc/nginx/conf.d/default.conf', content: nginx('interface') }]
    await stack.demo.expect('PUT', `/api/services/${id}/files`, { files })
    await stack.waitForLive(id, await stack.deploy(id))
    await shows('interface')

    await stack.demo.expect('PUT', `/api/services/${id}/redirects`, { redirects: [{ from: '/a/*', to: 'https://b.test/*' }] })
    await waitFor('redirection', async () => (await stack.visit(`${domains[0].hostname}`, '/a/x')).status === 301)

    stack.git.update('pile', { 'deploy/compose.yml': FOLLOWED.replace('../conf', '../absent') })
    const refused = await stack.demo.request('POST', `/api/services/${id}/deploy`, {})
    assert.equal(refused.status, 400, JSON.stringify(refused.body))
    assert.match(refused.body.error, /absent/)
    await shows('interface')
    await stack.remove(id)
  })

  test('donne plus de mémoire à un conteneur repris qui en manque', async () => {
    // Sage au déploiement, il demande 60 Mo une fois /tmp/go posé, à chaque démarrage.
    const script =
      'until [ -f /tmp/go ]; do sleep 1; done; head -c 60m /dev/zero | tail -c 60m > /dev/null || exit 3; sleep 100000'
    const compose = JSON.stringify({ services: { gourmand: { image: 'alpine:3', command: ['sh', '-c', script] } } })
    const { id, deployment } = await stack.createService({ kind: 'compose', name: 'gourmand', compose })
    await stack.waitForEnd(id, deployment)
    await setMeasuredMemory(id, { gourmand: 48 })
    await stack.waitForLive(id, await stack.deploy(id))
    const container = () => docker('ps', '-q', '--filter', `label=nkserv.service=${id}`)
    const limit = () => Number(docker('inspect', '-f', '{{.HostConfig.Memory}}', container())) / 1048576
    await waitFor('ancienne version retirée', async () => container().split('\n').length === 1)
    assert.equal(limit(), 48)
    docker('exec', container(), 'touch', '/tmp/go')
    try {
      await waitFor('limite doublée', async () => limit() === 96, 100_000)
    } catch (error) {
      const { usage, limits, notifications } = await stack.demo.expect('GET', '/api/me')
      console.log('# mémoire :', usage.memory_mb, limits.memoryMb, JSON.stringify(notifications.slice(0, 5)))
      console.log('#', docker('inspect', '-f', '{{json .State}} {{.RestartCount}}', container()))
      throw error
    }
    await waitFor('de nouveau en marche', async () => (await stack.service(id)).state === 'en marche', 60_000)
    await waitFor('limite enregistrée', async () => (await stack.service(id)).config.unitMemoryMb.gourmand === 96)
    await stack.waitForLive(id, await stack.deploy(id))
    await waitFor('limite gardée', async () => container().split('\n').length === 1 && limit() === 96)
    await stack.remove(id)
  })
}
