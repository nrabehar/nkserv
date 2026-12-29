import assert from 'node:assert/strict'
import { test } from 'node:test'
import { egressRules, parseAllowList } from '../../src/agent/runtime/egress-rules.ts'

test('les exceptions passent avant les refus', () => {
  const rules = egressRules({ interfaces: ['nkp+'], allow: ['10.0.0.5'], proxyPorts: [80] }).split('\n')
  const at = (part: string) => rules.findIndex((line) => line.includes(part))
  assert.ok(at('-d 10.0.0.5 -j RETURN') >= 0 && at('-d 10.0.0.5 -j RETURN') < at('-d 10.0.0.0/8 -j DROP'))
  assert.ok(at('-i nkp+ -o nkp+ -j RETURN') < at('-j DROP'))
  assert.ok(at('NKSERV-IN -i nkp+ -p udp --dport 53') < at('NKSERV-IN -i nkp+ -j DROP'))
})

test('la liste autorisée refuse ce qui n’est pas une adresse', () => {
  assert.deepEqual(parseAllowList(' 10.0.0.5, 10.1.0.0/24 '), ['10.0.0.5', '10.1.0.0/24'])
  assert.deepEqual(parseAllowList(undefined), [])
  assert.throws(() => parseAllowList('10.0.0.5 -j ACCEPT'), /invalide/)
})
