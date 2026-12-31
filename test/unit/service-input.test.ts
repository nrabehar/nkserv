import './env.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const { parseServiceInput } = await import('../../src/platform/modules/services/service.input.ts')

test('les réglages d’une image ne contiennent que ses propres champs', () => {
  const input = parseServiceInput('image', { image: 'nginx:1.29', port: 80, cpu: 0.25, memoryMb: 64, masterKey: 'x' })
  assert.deepEqual(JSON.parse(JSON.stringify(input)), {
    config: { image: 'nginx:1.29', port: 80 },
    cpu: 0.25,
    memoryMb: 64,
    volumes: [],
  })
})

test('les réglages Git reçoivent des valeurs par défaut', () => {
  const { config } = parseServiceInput('git', { url: 'https://github.com/a/b.git' })
  assert.deepEqual(JSON.parse(JSON.stringify(config)), {
    url: 'https://github.com/a/b.git',
    branch: 'main',
    root: '.',
    mode: 'auto',
    dockerfile: 'Dockerfile',
    port: 3000,
  })
})

test('une base reçoit un volume, une seule fois', () => {
  const created = parseServiceInput('database', { engine: 'postgres', volumeSizeMb: 512 })
  assert.deepEqual(created.config, { engine: 'postgres', version: '18' })
  assert.equal(created.volumes[0]?.sizeMb, 512)
  const updated = parseServiceInput('database', {}, { config: created.config, cpu: 0.5, memory_mb: 256 })
  assert.deepEqual(updated.volumes, [])
})

test('Compose : le fichier est chiffré et les ressources additionnées', () => {
  const compose = 'services:\n  a:\n    image: nginx\n    mem_limit: 64m\n  b:\n    image: redis\n    mem_limit: 32m\n'
  const { config, memoryMb } = parseServiceInput('compose', { compose })
  assert.equal(memoryMb, 96)
  assert.ok(config.composeEnc && !config.composeEnc.includes('nginx'))
  assert.equal(parseServiceInput('compose', {}, { config }).memoryMb, 96)
})

test('la version d’une base se choisit à la création et ne change plus', () => {
  const { config, volumes } = parseServiceInput('database', { engine: 'postgres', version: '16' })
  assert.deepEqual([config.version, volumes[0]!.path], ['16', '/var/lib/postgresql/data'])
  const later = parseServiceInput('database', { engine: 'mysql', version: '18' }, { config, cpu: 0.5, memory_mb: 256 })
  assert.deepEqual([later.config.engine, later.config.version], ['postgres', '16'])
  assert.throws(() => parseServiceInput('database', { engine: 'postgres', version: '9' }), /Version/)
})

test('changer de dépôt sans donner de branche ne garde pas celle de l’ancien', () => {
  const { config } = parseServiceInput('git', { url: 'https://github.com/a/b.git', branch: 'dev' })
  const old = { config, cpu: 0.5, memory_mb: 256 }
  const branch = (body: object) => (parseServiceInput('git', body, old).config as { branch: string }).branch
  assert.equal(branch({ url: 'https://github.com/a/c.git' }), 'main')
  assert.equal(branch({ url: 'https://github.com/a/b.git' }), 'dev')
  assert.equal(branch({ root: 'web' }), 'dev')
})
