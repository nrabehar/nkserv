import { queryOne, type Row } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { UUID_TEXT } from '../../core/validation.ts'
import { formatAriary } from './money.ts'
import { type Line, textPdf } from './pdf.ts'
import { REQUEST_COLUMNS } from './requests.service.ts'

/** Reçu d'un paiement validé. */
export async function receipt(user: Row, id: string): Promise<Buffer> {
  const payment = UUID_TEXT.test(id)
    ? await queryOne(
        `SELECT ${REQUEST_COLUMNS}, r.decided_at AS "decidedAt" FROM payment_requests r
         WHERE r.id = $1 AND r.user_id = $2 AND r.status = 'approved'`,
        [id, user.id],
      )
    : undefined
  if (!payment) throw new HttpError(404, 'Reçu introuvable')
  const day = (date: Date) => date.toLocaleDateString('fr-FR')
  const lines: Line[] = [
    { text: 'nkserv', bold: true, size: 20 },
    { text: 'Reçu de paiement', size: 14 },
    { text: user.email },
    { text: ' ' },
    { text: `Validé le ${day(payment.decidedAt)}` },
    { text: `${payment.method}, référence ${payment.reference}` },
    { text: ' ' },
    ...(payment.plan ? [{ text: `Abonnement ${payment.plan}, ${payment.months} mois, jusqu’au ${day(payment.paidUntil)}` }] : []),
    { text: 'Montant', bold: true, right: formatAriary(payment.amount) },
  ]
  return textPdf(lines)
}
