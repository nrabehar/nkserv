import { nameFromSource, randomSecret, uniqueName } from '../../web/src/lib/suggest.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseEnv, stringifyEnv } from '../../web/src/lib/env-file.ts'

test('les variables gardent leur valeur après un aller-retour', () => {
  const env = { URL: 'postgres://a:b=c@d', CLE: 'ligne 1\nligne "2"', CHEMIN: 'C:\\dossier', VIDE: '' }
  assert.deepEqual(parseEnv(stringifyEnv(env)), env)
  assert.throws(() => parseEnv('SANS_EGAL'), /Ligne sans/)
})

test('un nom est proposé à partir de la source et reste unique', () => {
  assert.equal(nameFromSource('https://forge.example/equipe/Ma_Boutique.git'), 'ma-boutique')
  assert.equal(nameFromSource('traefik/whoami:latest'), 'whoami')
  assert.equal(uniqueName('site', ['site', 'site-2']), 'site-3')
  assert.equal(uniqueName('', []), 'service')
})

test('un secret généré a la longueur voulue et change à chaque fois', () => {
  assert.equal(randomSecret(32).length, 32)
  assert.notEqual(randomSecret(), randomSecret())
})
