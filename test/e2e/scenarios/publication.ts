import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { ApiClient } from '../support/api-client.ts'
import { docker } from '../support/environment.ts'
import type { Stack } from '../support/stack.ts'
import { waitFor } from '../support/wait.ts'

const MB = 1024 ** 2
const IMAGE = 'traefik/whoami:latest'

/** Une application publiée, ses limites, son isolation et ses mises à jour. */
export function publicationScenario(stack: Stack, app: { id: string; host: string }) {
  test('déploie une image et la publie', async () => {
    const { id, deployment } = await stack.createService({
      kind: 'image',
      name: 'web',
      image: IMAGE,
      port: 80,
      memoryMb: 64,
      cpu: 0.25,
    })
    await stack.waitForLive(id, deployment)
    app.id = id
    app.host = (await stack.service(id)).domains[0].hostname
    await waitFor('site', async () => (await stack.visit(app.host)).status === 200)
  })

  test('applique les limites dans le noyau', async () => {
    const container = docker('ps', '-q', '--filter', `label=nkserv.service=${app.id}`)
    const { HostConfig } = JSON.parse(docker('inspect', container))[0]
    assert.equal(HostConfig.Memory, 64 * MB)
    assert.equal(HostConfig.NanoCpus, 0.25e9)
    assert.equal(HostConfig.Privileged, false)
    assert.match(HostConfig.CgroupParent, /nkserv/)
    const parent: string = HostConfig.CgroupParent
    const directory = `/sys/fs/cgroup${parent.endsWith('.slice') ? `/nkserv.slice/${parent}` : parent}`
    // Docker Desktop : le noyau est dans une machine virtuelle, l'agent y garde un conteneur témoin.
    const read = (file: string) =>
      process.platform === 'linux'
        ? readFileSync(`${directory}/${file}`, 'utf8').trim()
        : docker('exec', 'nkserv-cgroup', 'cat', `${directory}/${file}`)
    await waitFor('plafond', async () => Number(read('memory.max')) === stack.limits.memoryMb * MB, 15_000)
    assert.equal(read('cpu.max'), `${stack.limits.cpu * 100_000} 100000`)
  })

  test('refuse les dépassements de quota et les fichiers dangereux', async () => {
    const privileged = 'services:\n  a:\n    image: alpine\n    privileged: true\n'
    for (const [input, status] of [
      [{ kind: 'image', image: 'nginx', memoryMb: 1000 }, 409],
      [{ kind: 'image', image: 'nginx', cpu: 4 }, 409],
      [{ kind: 'compose', compose: privileged }, 400],
      [{ kind: 'database', engine: 'postgres', volumeSizeMb: 999_999 }, 409],
    ] as const) {
      const response = await stack.demo.request('POST', `/api/projects/${stack.projectId}/services`, { name: 'x', ...input })
      assert.equal(response.status, status, JSON.stringify(response.body))
    }
  })

  test('cache tout aux autres utilisateurs, même administrateurs', async () => {
    const { deployments } = await stack.service(app.id)
    for (const [method, path] of [
      ['GET', `/api/services/${app.id}`],
      ['DELETE', `/api/services/${app.id}`],
      ['POST', `/api/services/${app.id}/deploy`],
      ['POST', `/api/services/${app.id}/stop`],
      ['GET', `/api/services/${app.id}/logs`],
      ['POST', `/api/services/${app.id}/terminal`],
      ['GET', `/api/deployments/${deployments[0].id}/logs`],
      ['POST', `/api/projects/${stack.projectId}/services`],
    ] as const) {
      const body = method === 'POST' ? { kind: 'image', name: 'a', image: 'a' } : undefined
      assert.equal((await stack.admin.request(method, path, body)).status, 404, `${method} ${path}`)
    }
    const anonymous = new ApiClient()
    const forged = { origin: 'https://pirate.test' }
    assert.equal((await stack.demo.request('GET', '/api/admin')).status, 403)
    assert.equal((await stack.demo.request('POST', '/api/projects', { name: 'x' }, forged)).status, 403)
    assert.equal((await anonymous.request('GET', '/api/projects')).status, 401)
    assert.equal((await anonymous.request('GET', '/internal/traefik')).status, 404)
  })

  test('redéploie sans coupure', async () => {
    const results = { success: 0, failure: 0 }
    let visiting = true
    const traffic = (async () => {
      while (visiting) {
        results[(await stack.visit(app.host)).status === 200 ? 'success' : 'failure']++
        await sleep(20)
      }
    })()
    try {
      await stack.waitForLive(app.id, await stack.deploy(app.id))
      await sleep(12_000)
    } finally {
      visiting = false
      await traffic
    }
    console.log(`# ${results.success} requêtes réussies, ${results.failure} échec`)
    assert.ok(results.success > 50)
    assert.equal(results.failure, 0)
    const containers = docker('ps', '-aq', '--filter', `label=nkserv.service=${app.id}`).split('\n')
    assert.equal(containers.length, 1, 'ancienne version retirée')
  })

  test('garde la version en ligne quand la suivante échoue', async () => {
    await stack.demo.expect('PATCH', `/api/services/${app.id}`, { image: 'alpine:3' })
    const deployment = await stack.deploy(app.id)
    assert.equal((await stack.waitForEnd(app.id, deployment)).status, 'failed')
    assert.equal((await stack.visit(app.host)).status, 200)
    await stack.demo.expect('PATCH', `/api/services/${app.id}`, { image: IMAGE })
  })
}
