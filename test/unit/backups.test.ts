import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'

// Un faux Docker : il répond aux trois appels d'une commande et envoie `size` octets sur sa sortie.
const directory = await mkdtemp(join(tmpdir(), 'nkserv-'))
process.env.NKSERV_DOCKER_SOCKET = join(directory, 'docker.sock')
let size = 0
let exitCode = 0
const frame = (type: number, body: Buffer) => {
  const head = Buffer.alloc(8)
  head[0] = type
  head.writeUInt32BE(body.length, 4)
  return Buffer.concat([head, body])
}
const docker = http.createServer((request, response) =>
  response
    .writeHead(200, { 'content-type': 'application/json' })
    .end(JSON.stringify(request.method === 'POST' ? { Id: 'x' } : { ExitCode: exitCode })),
)
docker.on('upgrade', (_request, socket) => {
  socket.on('error', () => {})
  socket.write('HTTP/1.1 101 UPGRADED\r\nConnection: Upgrade\r\nUpgrade: tcp\r\n\r\n')
  if (exitCode) socket.write(frame(2, Buffer.from('accès refusé')))
  for (let left = size; left > 0; left -= 32768) socket.write(frame(1, Buffer.alloc(Math.min(left, 32768), 'a')))
  socket.end()
})
before(() => new Promise<void>((ok) => docker.listen(process.env.NKSERV_DOCKER_SOCKET, ok)))
after(async () => {
  docker.close()
  await rm(directory, { recursive: true })
})
const { saveOutput } = await import('../../src/agent/runtime/save-output.ts')
const { assertNotRestoring, whileRestoring } = await import('../../src/agent/runtime/restore-lock.ts')
const MB = 1048576
const save = (name: string, maxMb = 10) => saveOutput('c', ['dump'], join(directory, name), maxMb)

test('la sortie est écrite en entier', async () => {
  ;[size, exitCode] = [3 * MB + 5, 0]
  assert.deepEqual(await save('complete'), { sizeMb: 4 })
  assert.equal((await readFile(join(directory, 'complete'))).length, size)
})

test('quota dépassé ou commande en échec : aucun fichier ne reste', async () => {
  ;[size, exitCode] = [5 * MB, 0]
  await assert.rejects(save('grosse', 2), /quota de disque/)
  assert.equal(existsSync(join(directory, 'grosse')), false)
  ;[size, exitCode] = [100, 1]
  await assert.rejects(save('ratee'), /accès refusé/)
  assert.equal(existsSync(join(directory, 'ratee')), false)
})

test('une écriture impossible est une erreur, pas un arrêt de l’agent', { skip: process.getuid?.() === 0 }, async () => {
  ;[size, exitCode] = [5 * MB, 0]
  await writeFile(join(directory, 'protegee'), '', { mode: 0o400 })
  await assert.rejects(save('protegee'), /EACCES/)
})

test('pendant une restauration, rien ne relance le service', async () => {
  const gate = Promise.withResolvers<void>()
  const work = whileRestoring('s', () => gate.promise)
  assert.throws(() => assertNotRestoring('s'), /restauration est en cours/)
  assertNotRestoring('autre')
  await assert.rejects(
    whileRestoring('s', async () => {}),
    /restauration est en cours/,
  )
  gate.resolve()
  await work
  assertNotRestoring('s')
  await assert.rejects(
    whileRestoring('s', async () => {
      throw new Error('raté')
    }),
    /raté/,
  )
  assertNotRestoring('s')
})
