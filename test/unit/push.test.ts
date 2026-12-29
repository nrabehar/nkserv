import assert from 'node:assert/strict'
import { test } from 'node:test'
import { baseImages } from '../../src/agent/build/base-images.ts'
import { touchesFolder } from '../../src/platform/modules/git/push-paths.ts'

const push = (...files: string[]) => ({ commits: [{ added: [], modified: files, removed: [] }] })

test('push : ignoré seulement si le dossier du service n’est pas touché', () => {
  assert.equal(touchesFolder(push('web/a.ts'), 'api'), false)
  assert.equal(touchesFolder(push('api/a.ts'), 'api'), true)
  assert.equal(touchesFolder(push('api-doc/a.md'), 'api'), false)
  assert.equal(touchesFolder(push('web/a.ts'), '.'), true)
  assert.equal(touchesFolder({}, 'api'), true)
  assert.equal(touchesFolder({ commits: Array(20).fill(push('web/a').commits[0]) }, 'api'), true)
})

test('images de base : les « FROM » externes, sans étapes ni variables', () => {
  const file = 'FROM golang:1 AS build\nRUN x\nfrom --platform=linux/amd64 alpine:3\nFROM build\nFROM scratch\nFROM ${BASE}\n'
  assert.deepEqual(baseImages(file), ['golang:1', 'alpine:3'])
})
