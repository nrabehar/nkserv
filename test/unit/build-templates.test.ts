import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { GENERATED_DOCKERFILES, nodeMode } from '../../src/agent/build/templates.ts'

test('un projet Node qui se construit sans démarrer de serveur est un site', () => {
  const mode = (content: object) => nodeMode(JSON.stringify(content))
  assert.equal(mode({ scripts: { dev: 'vite', build: 'vite build' } }), 'site')
  assert.equal(mode({ scripts: { build: 'next build', start: 'next start' } }), 'node')
  assert.equal(mode({ scripts: { build: 'tsc' }, main: 'dist/index.js' }), 'node')
  assert.equal(mode({}), 'node')
  assert.equal(nodeMode('{ illisible'), 'node')
})

test('les scripts des Dockerfile générés sont du shell valide', () => {
  for (const [mode, dockerfile] of Object.entries(GENERATED_DOCKERFILES)) {
    assert.doesNotMatch(dockerfile, /undefined/, mode)
    const joined = dockerfile.replaceAll('\\\n', '')
    const commands = [...joined.matchAll(/^RUN (?:--\S+ )?(.*)$/gm)].map((match) => match[1])
    const script = /<<'NKSERV'.*\n([\s\S]*?)NKSERV\n/.exec(dockerfile)?.[1]
    for (const command of script ? [...commands, script] : commands) {
      const check = spawnSync('sh', ['-n'], { input: command, encoding: 'utf8' })
      assert.equal(check.status, 0, `${mode} : ${check.stderr}\n${command}`)
    }
  }
})
