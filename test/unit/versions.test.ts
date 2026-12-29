import assert from 'node:assert/strict'
import { test } from 'node:test'
import './env.ts'

const { isNewer, newestRelease } = await import('../../src/platform/modules/updates/versions.ts')
const { parseTags } = await import('../../src/platform/modules/git/ref-advertisement.ts')

const packet = (line: string) => (line.length + 5).toString(16).padStart(4, '0') + line + '\n'

test('versions : seule une version publiée plus récente est proposée', () => {
  assert.equal(newestRelease(['v0.2.0', 'v0.10.0', 'v0.9.9', 'v1.0.0-rc1', 'essai'], '0.1.0'), 'v0.10.0')
  assert.equal(newestRelease(['v0.1.0', '0.0.9'], '0.1.0'), null)
  assert.equal(isNewer('1.0.0', '0.99.99'), true)
  assert.equal(isNewer('v1.0.0; rm', '0.1.0'), false)
})

test('versions : les étiquettes annoncées sont lues une fois chacune', () => {
  const sha = 'a'.repeat(40)
  const body = ['refs/heads/main', 'refs/tags/v0.2.0', 'refs/tags/v0.2.0^{}'].map((ref) => packet(`${sha} ${ref}`)).join('')
  assert.deepEqual(parseTags(Buffer.from(body)), ['v0.2.0'])
})
