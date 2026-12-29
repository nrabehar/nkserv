import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { buildArgs, envFile } from '../../src/agent/build/build-env.ts'

test('le fichier de variables garde les valeurs telles quelles', () => {
  const values = { SIMPLE: 'a', PIEGE: `'; echo pirate; $(id) \`id\` "x"`, LIGNES: 'un\ndeux', VIDE: '' }
  const script = `${envFile(values)}printf '%s|' "$SIMPLE" "$PIEGE" "$LIGNES" "$VIDE"`
  assert.equal(execFileSync('sh', ['-c', script], { encoding: 'utf8' }), Object.values(values).join('|') + '|')
})

test('les arguments de build ne peuvent pas régler BuildKit', () => {
  assert.deepEqual(buildArgs({ A: '1=2', BUILDKIT_SYNTAX: 'intrus/frontend' }), ['--opt=build-arg:A=1=2'])
})
