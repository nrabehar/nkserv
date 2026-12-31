import assert from 'node:assert/strict'
import { test } from 'node:test'
import './env.ts'

const { parseCompose } = await import('../../src/platform/modules/services/compose.parser.ts')
const { COMPOSE_TEMPLATES } = await import('../../web/src/features/new-service/presets.ts')

test('chaque pile du catalogue est acceptée par la plateforme', () => {
  for (const template of COMPOSE_TEMPLATES)
    assert.ok(parseCompose(template.text.replaceAll('__SECRET__', 'x'), { cpu: 0.25, memoryMb: 128 }).length, template.label)
})

test('l’interface propose les mêmes versions de bases que la plateforme', async () => {
  const { ENGINES: offered } = await import('../../web/src/features/new-service/presets.ts')
  const { ENGINES } = await import('../../src/platform/modules/databases/engines.ts')
  assert.deepEqual(
    Object.fromEntries(offered.map(({ value, versions }) => [value, versions])),
    Object.fromEntries(Object.entries(ENGINES).map(([engine, { versions }]) => [engine, versions])),
  )
})
