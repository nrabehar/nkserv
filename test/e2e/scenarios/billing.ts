import assert from 'node:assert/strict'
import { test } from 'node:test'
import { docker } from '../support/environment.ts'
import type { Stack } from '../support/stack.ts'
import { waitFor } from '../support/wait.ts'

export function billingScenario(stack: Stack, app: { id: string; host: string }) {
  test('arrête les applications quand l’abonnement expire et les relance au renouvellement', async () => {
    await stack.subscribeUntil(new Date(Date.now() - 30 * 86_400_000))
    await waitFor('suspension', async () => (await stack.demo.expect('GET', '/api/me')).status === 'suspended', 20_000)
    await waitFor('arrêt', async () => docker('ps', '-q', '--filter', `label=nkserv.user=${stack.demoId}`) === '')
    assert.notEqual((await stack.visit(app.host)).status, 200)
    assert.equal((await stack.demo.request('POST', `/api/services/${app.id}/deploy`, {})).status, 403)
    await stack.subscribeUntil(null)
    await waitFor('reprise', async () => (await stack.visit(app.host)).status === 200)
  })

  test('supprime tout sans rien laisser', async () => {
    const images = docker('images', '-q', '--filter', 'reference=nkserv/*')
    assert.notEqual(images, '', 'des versions construites sont conservées')
    const projects = await stack.demo.expect('GET', '/api/projects')
    for (const service of projects.flatMap((project: any) => project.services)) await stack.remove(service.id)
    await stack.demo.expect('DELETE', `/api/projects/${stack.projectId}`)
    const owned = ['--filter', `label=nkserv.user=${stack.demoId}`]
    assert.equal(docker('ps', '-aq', ...owned), '')
    assert.equal(docker('volume', 'ls', '-q', ...owned), '')
    assert.equal(docker('images', '-q', '--filter', 'reference=nkserv/*'), '')
  })
}
