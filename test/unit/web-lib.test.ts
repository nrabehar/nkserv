import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fillDays } from '../../web/src/lib/daily-spend.ts'
import { parseEnv, stringifyEnv } from '../../web/src/lib/env-file.ts'

test('le graphique couvre tous les jours, le plus récent à la fin', () => {
  const days = fillDays([{ day: '2026-12-27', amount: 2 }], 3, Date.parse('2026-12-28T10:00:00Z'))
  assert.deepEqual(days, [
    { day: '2026-12-26', amount: 0 },
    { day: '2026-12-27', amount: 2 },
    { day: '2026-12-28', amount: 0 },
  ])
})

test('les variables gardent leur valeur après un aller-retour', () => {
  const env = { URL: 'postgres://a:b=c@d', CLE: 'ligne 1\nligne "2"', CHEMIN: 'C:\\dossier', VIDE: '' }
  assert.deepEqual(parseEnv(stringifyEnv(env)), env)
  assert.throws(() => parseEnv('SANS_EGAL'), /Ligne sans/)
})
