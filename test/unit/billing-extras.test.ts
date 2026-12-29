import assert from 'node:assert/strict'
import { test } from 'node:test'
import './env.ts'

const { textPdf } = await import('../../src/platform/modules/billing/pdf.ts')

test('le PDF a des positions d’objets exactes, même sur deux pages', () => {
  const pdf = textPdf(Array.from({ length: 60 }, (_, i) => ({ text: `Ligne ${i} (été)`, right: '1 Ar' }))).toString('latin1')
  assert.match(pdf, /\/Count 2/)
  const table = pdf.slice(Number(/startxref\n(\d+)/.exec(pdf)![1]))
  const offsets = [...table.matchAll(/^(\d{10}) 00000 n $/gm)].map((match) => Number(match[1]))
  offsets.forEach((offset, i) => assert.ok(pdf.startsWith(`${i + 1} 0 obj`, offset), `objet ${i + 1}`))
})
