import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import './env.ts'
import { tar } from '../../src/agent/docker/tar.ts'

const { filesOf, parseFiles } = await import('../../src/platform/modules/services/service.files.ts')

test('un fichier de configuration a un chemin absolu, sûr et unique', () => {
  const file = (path: unknown, extra = {}) => ({ path, content: 'x', ...extra })
  assert.deepEqual(parseFiles([file('/etc/nginx/nginx.conf')], []), [{ path: '/etc/nginx/nginx.conf', content: 'x' }])
  for (const path of ['etc/a', '/a/../b', '/proc/x', '/dev/x', '/etc/hosts', '/a/', '//a', '/a b', '/a\n', `/${'a'.repeat(100)}`])
    assert.throws(() => parseFiles([file(path)], []), /Chemin/, String(path))
  assert.throws(() => parseFiles([file('/a'), file('/a')], []), /même chemin/)
  assert.throws(() => parseFiles([{ path: '/a', content: 'x'.repeat(600_000) }], []), /512 Ko/)
  assert.throws(() => parseFiles([file('/a')], ['web']), /Conteneur/)
  assert.throws(() => parseFiles([file('/a', { unit: 'autre' })], ['web']), /inconnu/)
})

test('dans un Compose, chaque conteneur reçoit seulement ses fichiers', () => {
  const files = parseFiles(
    [
      { path: '/a', content: '1', unit: 'web' },
      { path: '/a', content: '2', unit: 'base' },
    ],
    ['web', 'base'],
  )
  assert.deepEqual(filesOf(files, 'base'), [{ path: '/a', content: '2' }])
})

test('l’archive est lisible par tar, accents et contenu vide compris', () => {
  const folder = mkdtempSync(join(tmpdir(), 'nkserv-tar-'))
  try {
    const input = tar([
      { path: '/etc/app/a.conf', content: 'été\n'.repeat(300) },
      { path: '/vide', content: '' },
      { path: '/b', content: 'y'.repeat(512) },
    ])
    execFileSync('tar', ['-xf', '-', '-C', folder], { input })
    assert.equal(readFileSync(join(folder, 'etc/app/a.conf'), 'utf8'), 'été\n'.repeat(300))
    assert.equal(readFileSync(join(folder, 'vide'), 'utf8'), '')
    assert.equal(readFileSync(join(folder, 'b'), 'utf8').length, 512)
  } finally {
    rmSync(folder, { recursive: true })
  }
})
