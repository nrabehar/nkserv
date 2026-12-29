import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseCron } from '../../src/platform/modules/tasks/cron.ts'

const at = (iso: string) => new Date(iso)

test('les champs, les pas, les listes et les intervalles', () => {
  assert.ok(parseCron('*/5 * * * *')(at('2026-01-01T10:35:00Z')))
  assert.ok(!parseCron('*/5 * * * *')(at('2026-01-01T10:36:00Z')))
  assert.ok(parseCron('30 6 * * 1-5')(at('2026-01-05T06:30:00Z')), 'lundi')
  assert.ok(!parseCron('30 6 * * 1-5')(at('2026-01-04T06:30:00Z')), 'dimanche')
  assert.ok(parseCron('0 2,14 * * 7')(at('2026-01-04T14:00:00Z')), '7 vaut dimanche')
})

test('jour du mois ou jour de semaine quand les deux sont précisés', () => {
  const matches = parseCron('0 0 1 * 1')
  assert.ok(matches(at('2026-01-01T00:00:00Z')), 'le 1er, un jeudi')
  assert.ok(matches(at('2026-01-05T00:00:00Z')), 'un lundi')
  assert.ok(!matches(at('2026-01-06T00:00:00Z')))
})

test('un calendrier faux est refusé', () => {
  for (const bad of ['* * * *', '61 * * * *', '* 24 * * *', '*/0 * * * *', '5-1 * * * *', 'a * * * *'])
    assert.throws(() => parseCron(bad), /invalide/, bad)
})
