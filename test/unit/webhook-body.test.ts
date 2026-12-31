import assert from 'node:assert/strict'
import { test } from 'node:test'
import { webhookBody } from '../../src/platform/modules/notifications/webhook-body.ts'

const parsed = (address: string, message = 'Panne') => JSON.parse(webhookBody(address, message).body)

test('Slack et Discord lisent le même message', () => {
  assert.deepEqual(parsed('https://hooks.slack.com/services/a'), { text: 'Panne', content: 'Panne', source: 'nkserv' })
  assert.equal(parsed('https://discord.com/api/webhooks/a', 'x'.repeat(3000)).content.length, 1900)
})

test('chaque messagerie reçoit son format', () => {
  assert.deepEqual(parsed('https://chat.googleapis.com/v1/spaces/a/messages?key=b'), { text: 'Panne' })
  assert.deepEqual(parsed('https://api.telegram.org/bot1:a/sendMessage?chat_id=-42'), { chat_id: '-42', text: 'Panne' })
  assert.equal(webhookBody('https://ntfy.sh/sujet', 'Panne').body, 'Panne')
  const card = parsed('https://prod-1.westeurope.logic.azure.com/workflows/a').attachments[0]
  assert.equal(card.content.body[0].text, 'Panne')
})

test('un nom ressemblant ne change pas le format', () => {
  assert.equal(parsed('https://chat.googleapis.com.exemple.org/a').source, 'nkserv')
  assert.equal(parsed('https://fauxlogic.azure.com/a').source, 'nkserv')
})
