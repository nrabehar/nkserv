import assert from 'node:assert/strict'
import { test } from 'node:test'
import { listeningPorts } from '../../src/agent/runtime/listening-ports.ts'

const HEAD = '  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode\n'

test('distingue les ports ouverts, locaux et les connexions en cours', () => {
  const table =
    HEAD +
    '   0: 00000000:1F90 00000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 1\n' +
    '   1: 0100007F:0BB8 00000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 2\n' +
    '   2: 0B00007F:9C41 00000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 3\n' +
    '   3: 020011AC:C350 030011AC:1538 01 00000000:00000000 00:00000000 00000000     0        0 4\n' +
    HEAD +
    '   0: 00000000000000000000000000000000:1F90 00000000000000000000000000000000:0000 0A 0:0 0:0 0 0 0 5\n' +
    '   1: 00000000000000000000000001000000:2328 00000000000000000000000000000000:0000 0A 0:0 0:0 0 0 0 6\n'
  assert.deepEqual(listeningPorts(table), { open: [8080], local: [3000, 9000] })
})

test('une table absente ou illisible ne donne aucun port', () => {
  assert.deepEqual(listeningPorts('cat: not found'), { open: [], local: [] })
})
