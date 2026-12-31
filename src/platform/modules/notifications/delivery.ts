// Envoi d'une alerte hors de l'interface : e-mail du compte et adresse de webhook.
import nodemailer from 'nodemailer'
import { config } from '../../core/config.ts'
import { decrypt } from '../../core/crypto.ts'
import { queryOne } from '../../core/database.ts'
import { HttpError } from '../../core/errors.ts'
import { fetchPublicUrl } from '../../core/outbound.ts'

const transport = config.smtpUrl ? nodemailer.createTransport(config.smtpUrl) : undefined

export const emailAvailable = !!transport

export const sendMail = (to: string, subject: string, text: string) =>
  transport!.sendMail({ from: config.mailFrom, to, subject, text })

/** « text » est lu par Slack et Mattermost, « content » par Discord. */
export async function postWebhook(url: string, message: string): Promise<void> {
  const response = await fetchPublicUrl(url, 'Webhook', {
    method: 'POST',
    signal: AbortSignal.timeout(8000),
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: message, content: message.slice(0, 1900), source: 'nkserv' }),
  }).catch((error) => {
    if (error instanceof HttpError) throw error
    throw new Error('Webhook injoignable')
  })
  await response.body?.cancel()
  if (response.status >= 300) throw new Error(`Le webhook a répondu ${response.status}`)
}

/** Renvoie les canaux en échec, avec la raison. */
export async function deliver(userId: string, message: string): Promise<string[]> {
  const user = await queryOne('SELECT email, alert_email, alert_webhook_enc FROM users WHERE id = $1', [userId])
  if (!user) return []
  const sends: Promise<unknown>[] = []
  if (user.alert_email && transport)
    sends.push(
      transport.sendMail({
        from: config.mailFrom,
        to: user.email,
        subject: `nkserv : ${message.slice(0, 120)}`,
        text: `${message}\n\n${config.publicUrl}`,
      }),
    )
  if (user.alert_webhook_enc) sends.push(postWebhook(decrypt(user.alert_webhook_enc), message))
  const results = await Promise.allSettled(sends)
  return results.flatMap((result) => (result.status === 'rejected' ? [(result.reason as Error).message] : []))
}
