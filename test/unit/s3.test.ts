import assert from 'node:assert/strict'
import { test } from 'node:test'
import { presign } from '../../src/platform/core/s3.ts'

test('signature conforme à l’exemple publié par AWS', () => {
  const url = presign(
    new URL('https://examplebucket.s3.amazonaws.com/test.txt'),
    'GET',
    { region: 'us-east-1', accessKey: 'AKIAIOSFODNN7EXAMPLE', secretKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' },
    86400,
    new Date('2013-05-24T00:00:00Z'),
  )
  assert.match(url, /X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404$/)
})
