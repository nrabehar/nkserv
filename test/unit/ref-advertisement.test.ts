import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseRefAdvertisement } from '../../src/platform/modules/git/ref-advertisement.ts'

const line = (text: string) => (Buffer.byteLength(text) + 4).toString(16).padStart(4, '0') + text
const sha = 'a'.repeat(40)

test('les branches et la branche par défaut sont lues', () => {
  const body = Buffer.from(
    line('# service=git-upload-pack\n') +
      '0000' +
      line(`${sha} HEAD\0multi_ack symref=HEAD:refs/heads/main agent=git/2\n`) +
      line(`${sha} refs/heads/main\n`) +
      line(`${sha} refs/heads/feature/x\n`) +
      line(`${sha} refs/tags/v1\n`) +
      '0000',
  )
  assert.deepEqual(parseRefAdvertisement(body), { branches: ['feature/x', 'main'], defaultBranch: 'main' })
})

test('une réponse qui ne vient pas de Git ne donne aucune branche', () => {
  assert.deepEqual(parseRefAdvertisement(Buffer.from('<html></html>')), { branches: [], defaultBranch: null })
})
