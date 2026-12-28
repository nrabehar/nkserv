import assert from 'node:assert/strict'
import { test } from 'node:test'
import { docker } from '../support/environment.ts'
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
}
