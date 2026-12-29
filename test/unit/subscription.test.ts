import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addMonths, nextEnd, subscriptionState } from '../../src/platform/modules/billing/subscription.ts'

const now = new Date('2026-12-29T10:00:00Z')
const days = (count: number) => new Date(now.getTime() + count * 86_400_000)

test('l’état suit la date de fin, avec sept jours de délai', () => {
  assert.equal(subscriptionState(null, now), 'free')
  assert.equal(subscriptionState(days(1), now), 'active')
  assert.equal(subscriptionState(days(-6), now), 'grace')
  assert.equal(subscriptionState(days(-8), now), 'expired')
})

test('un mois de plus reste dans le mois suivant', () => {
  assert.equal(addMonths(new Date('2027-01-31T00:00:00Z'), 1).toISOString().slice(0, 10), '2027-02-28')
})

test('renouveler prolonge la date de fin, même pendant le délai', () => {
  const renew = (paidUntil: Date) => nextEnd({ samePlan: true, paidUntil, oldPrice: 10, newPrice: 10, months: 1 }, now)
  assert.deepEqual(renew(days(10)), addMonths(days(10), 1))
  assert.deepEqual(renew(days(-3)), addMonths(days(-3), 1))
  assert.deepEqual(renew(days(-30)), addMonths(now, 1))
})

test('changer d’offre convertit les jours restants selon le prix', () => {
  const change = (oldPrice: number, newPrice: number) =>
    nextEnd({ samePlan: false, paidUntil: days(20), oldPrice, newPrice, months: 1 }, now)
  assert.deepEqual(change(10, 20), addMonths(days(10), 1))
  assert.deepEqual(change(20, 10), addMonths(days(40), 1))
  assert.deepEqual(change(0, 10), addMonths(now, 1))
})
