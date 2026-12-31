import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { test } from 'node:test'
import { ApiClient } from '../support/api-client.ts'
import { RUN_ID, docker } from '../support/environment.ts'
import { REPOSITORY_URL } from '../support/git-server.ts'
import type { Stack } from '../support/stack.ts'
import { waitFor } from '../support/wait.ts'

const BASE = 'FROM busybox:stable\n'
const WEB_DOCKERFILE = `${BASE}COPY index.html /www/index.html\nCMD ["httpd","-f","-p","3000","-h","/www"]\n`

/** Construction depuis Git, webhook, retour arrière et limites des builds. */
export function buildScenario(stack: Stack) {
  let serviceId = ''

  test('construit depuis Git, suit les push et revient en arrière', async () => {
    stack.git.commit({ Dockerfile: WEB_DOCKERFILE, 'index.html': 'version-1' })
    const created = await stack.createService({
      kind: 'git',
      name: 'app',
      url: REPOSITORY_URL,
      branch: 'main',
      port: 3000,
      memoryMb: 64,
      cpu: 0.25,
      env: { CLE: 'valeur-secrete-1' },
    })
    serviceId = created.id
    await stack.waitForLive(serviceId, created.deployment)
    const { domains, hook } = await stack.service(serviceId)
    const showsVersion = (version: string) =>
      waitFor(version, async () => (await stack.visit(domains[0].hostname)).body.trim() === version)
    await showsVersion('version-1')

    const commit = stack.git.commit({ 'index.html': 'version-2' })
    const body = JSON.stringify({ ref: 'refs/heads/main', after: commit })
    const push = (secret: string) =>
      new ApiClient().request('POST', `/hooks/${serviceId}`, body, {
        'x-hub-signature-256': 'sha256=' + createHmac('sha256', secret).update(body).digest('hex'),
        'x-github-event': 'push',
        'x-github-delivery': `d-${RUN_ID}`,
      })
    assert.equal((await push('faux')).status, 401)
    const accepted = await push(hook.secret)
    assert.equal(accepted.status, 202, JSON.stringify(accepted.body))
    assert.equal((await push(hook.secret)).body.deployment, null, 'livraison en double ignorée')
    await stack.waitForLive(serviceId, accepted.body.deployment)
    await showsVersion('version-2')

    await stack.waitForLive(serviceId, await stack.deploy(serviceId, { rollbackTo: created.deployment }))
    await showsVersion('version-1')
  })

  // Sans Dockerfile : le langage est reconnu et le résultat répond sur le port donné.
  const languages = {
    python: {
      'requirements.txt': '',
      Procfile: 'web: python -m http.server $PORT --directory pages\n',
      'pages/index.html': 'python',
    },
    site: {
      'package.json': JSON.stringify({ name: 's', scripts: { build: 'mkdir dist && echo site > dist/index.html' } }),
    },
  }
  for (const [name, files] of Object.entries(languages))
    test(`construit sans Dockerfile : ${name}`, async () => {
      stack.git.branch(`langage-${name}`, files)
      const { id, deployment } = await stack.createService({
        kind: 'git',
        name: `langage-${name}`,
        url: REPOSITORY_URL,
        branch: `langage-${name}`,
        memoryMb: 128,
        cpu: 0.25,
      })
      await stack.waitForLive(id, deployment)
      const { domains } = await stack.service(id)
      await waitFor(name, async () => (await stack.visit(domains[0].hostname)).body.trim() === name)
      await stack.remove(id)
    })

  const refusals = [
    {
      title: 'trop long',
      files: { Dockerfile: `${BASE}RUN sleep 600\n` },
      limits: { buildTimeoutSec: 30 },
      error: /durée maximale/,
    },
    {
      title: 'trop gourmand en mémoire',
      files: { Dockerfile: `${BASE}RUN tail /dev/zero\n` },
      limits: { buildMemoryMb: 256 },
      error: /mémoire|échoué/,
    },
    {
      title: 'dont l’image est trop grande',
      files: { Dockerfile: `${BASE}RUN dd if=/dev/urandom of=/x bs=1M count=40\n` },
      limits: { imageMb: 20 },
      error: /maximum 20 Mo/,
    },
    {
      title: 'dont les sources sont trop grandes',
      files: { Dockerfile: BASE, gros: 'x'.repeat(3 << 20) },
      limits: { sourceMb: 1 },
      error: /sources au-delà/,
    },
  ]
  for (const { title, files, limits, error } of refusals)
    test(`arrête un build ${title}`, async () => {
      await stack.overrideLimits(limits)
      stack.git.commit(files as Record<string, string>)
      const deployment = await stack.deploy(serviceId)
      const result = await stack.waitForEnd(serviceId, deployment)
      assert.equal(result.status, 'failed')
      assert.match(result.error, error)
      await waitFor('build supprimé', async () => docker('ps', '-aq', '--filter', `label=nkserv.build=${deployment}`) === '')
    })

  test('annule un build en cours', async () => {
    await stack.overrideLimits({})
    stack.git.commit({ gros: '', Dockerfile: `${BASE}RUN sleep 300\n` })
    const deployment = await stack.deploy(serviceId)
    await waitFor('construction', async () => (await stack.deploymentLog(deployment)).includes('Construction'))
    await stack.demo.expect('POST', `/api/deployments/${deployment}/cancel`, {})
    assert.equal((await stack.waitForEnd(serviceId, deployment, 20_000)).status, 'canceled')
  })
}
