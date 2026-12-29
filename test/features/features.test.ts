// Fonctionnalités vérifiées à part, sur la même pile réelle : plus rapide que la suite complète.
import assert from 'node:assert/strict'
import http from 'node:http'
import { after, before, describe, test } from 'node:test'
import { docker } from '../e2e/support/environment.ts'
import { REPOSITORY_URL } from '../e2e/support/git-server.ts'
import { Stack } from '../e2e/support/stack.ts'
import { waitFor } from '../e2e/support/wait.ts'

const stack = new Stack()
const received: string[] = []
const hook = http.createServer((request, response) => {
  let body = ''
  request.on('data', (chunk) => (body += chunk))
  request.on('end', () => {
    received.push(JSON.parse(body).text)
    response.end()
  })
})
const container = (serviceId: string) => docker('ps', '-q', '--filter', `label=nkserv.service=${serviceId}`)

before(
  async () => {
    hook.listen(18078, '127.0.0.1')
    await stack.start()
    await stack.setBaseOverrides({ cpu: 3, memoryMb: 1536 })
    await stack.demo.expect('PUT', '/api/alerts', { webhook: 'http://127.0.0.1:18078/' })
  },
  { timeout: 150_000 },
)

after(async () => {
  await stack.demo.request('PUT', '/api/alerts', { webhook: '' })
  await stack.demo.request('PUT', '/api/backup-target', {})
  hook.close()
  await stack.stop()
})

describe('application', { concurrency: 1 }, () => {
  let id = ''
  const DOCKERFILE = 'FROM busybox:stable\nCMD ["httpd","-f","-p","3000","-h","/etc"]\n'

  test('lance la commande avant déploiement, et garde l’ancienne version si elle échoue', async () => {
    stack.git.commit({ Dockerfile: DOCKERFILE })
    const created = await stack.createService({
      kind: 'git',
      name: 'appli',
      url: REPOSITORY_URL,
      branch: 'main',
      port: 3000,
      memoryMb: 64,
      cpu: 0.25,
      env: { CLE: 'valeur' },
    })
    id = created.id
    await stack.waitForLive(id, created.deployment)
    await stack.demo.expect('PUT', `/api/services/${id}/release-command`, { command: 'echo migration-$CLE' })
    const good = await stack.deploy(id)
    await stack.waitForLive(id, good)
    assert.match(await stack.deploymentLog(good), /migration-/)

    await stack.demo.expect('PUT', `/api/services/${id}/release-command`, { command: 'exit 3' })
    const bad = await stack.waitForEnd(id, await stack.deploy(id))
    assert.equal(bad.status, 'failed')
    assert.match(bad.error, /code 3/)
    assert.equal((await stack.service(id)).currentDeployment, good)
    assert.equal(docker('ps', '-aq', '--filter', 'label=nkserv.release'), '', 'conteneur jetable retiré')
  })

  test('exécute une tâche à la demande puis à l’heure dite', async () => {
    const input = { name: 'bonjour', schedule: '* * * * *', command: 'echo bonjour-$CLE' }
    const task = await stack.demo.expect('POST', `/api/services/${id}/tasks`, input)
    const read = async () => (await stack.demo.expect('GET', `/api/services/${id}/tasks`)).tasks[0]
    await stack.demo.expect('POST', `/api/tasks/${task.id}/run`, {})
    const first = await read()
    assert.equal(first.lastCode, 0)
    assert.equal(first.lastOutput.trim(), 'bonjour-valeur')
    await waitFor('exécution planifiée', async () => (await read()).lastRun !== first.lastRun, 100_000)
    assert.equal((await stack.admin.request('POST', `/api/tasks/${task.id}/run`, {})).status, 404)
  })

  test('mesure la consommation en direct', async () => {
    await waitFor(
      'mesures',
      async () => (await stack.demo.expect('GET', `/api/services/${id}/metrics`)).points.length > 0,
      90_000,
    )
  })

  test('prévient par webhook quand l’application tombe, puis quand elle revient', async () => {
    const running = container(id)
    docker('pause', running)
    try {
      await waitFor('alerte de panne', async () => received.some((text) => text.includes('« appli » ne répond plus')), 60_000)
    } finally {
      docker('unpause', running)
    }
    await waitFor('alerte de retour', async () => received.some((text) => text.includes('« appli » est revenue')), 60_000)
  })
})

describe('sauvegardes externes', { concurrency: 1 }, () => {
  const STORE = 'nk-essai-s3'
  const keys = { accessKey: 'essai-acces', secretKey: 'essai-secret-local' }

  test('copie la sauvegarde vers un stockage S3, la rend téléchargeable, puis la retire', async () => {
    docker('rm', '-f', STORE)
    docker(
      'run',
      '-d',
      '--name',
      STORE,
      '-p',
      '127.0.0.1:9000:9000',
      '-e',
      `RUSTFS_ACCESS_KEY=${keys.accessKey}`,
      '-e',
      `RUSTFS_SECRET_KEY=${keys.secretKey}`,
      'rustfs/rustfs:latest',
    )
    try {
      const target = { endpoint: 'http://127.0.0.1:9000', bucket: 'sauvegardes', region: 'us-east-1', ...keys }
      await waitFor('stockage', async () => (await fetch(target.endpoint)).status > 0, 60_000)
      const { presign, objectUrl } = await import('../../src/platform/core/s3.ts')
      const bucket = new URL(`${target.endpoint}/${target.bucket}`)
      assert.equal((await fetch(presign(bucket, 'PUT', target, 60), { method: 'PUT' })).status, 200, 'compartiment')
      await stack.demo.expect('PUT', '/api/backup-target', target)
      const created = await stack.createService({ kind: 'database', name: 'base', engine: 'postgres', memoryMb: 256 })
      await stack.waitForLive(created.id, created.deployment)
      // Le serveur PostgreSQL peut encore initialiser la base quand le conteneur est en marche.
      await waitFor(
        'sauvegarde',
        async () => {
          return (await stack.demo.request('POST', `/api/services/${created.id}/backups`)).status === 200
        },
        90_000,
      )
      const backup = (await stack.service(created.id)).backups.find((entry: any) => entry.status === 'done')
      assert.equal(backup.offsite, true, backup.offsiteError)
      const { url } = await stack.demo.expect('GET', `/api/backups/${backup.id}/download`)
      const copy = await (await fetch(url)).text()
      assert.ok(copy.startsWith('PGDMP'), 'la copie est bien un export PostgreSQL')
      const key = new URL(url).pathname.slice(`/${target.bucket}/`.length)
      await stack.demo.expect('DELETE', `/api/backups/${backup.id}`)
      const gone = presign(objectUrl(target, decodeURIComponent(key)), 'GET', target, 60)
      assert.equal((await fetch(gone)).status, 404)
      await stack.remove(created.id)
    } finally {
      docker('rm', '-f', STORE)
    }
  })
})
