// Chaque messagerie attend son propre format ; les autres adresses reçoivent un JSON lisible par Slack, Mattermost et Discord.
type WebhookBody = { headers: Record<string, string>; body: string }

const json = (value: unknown): WebhookBody => ({
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(value),
})

const isTeams = (host: string) =>
  ['.webhook.office.com', '.logic.azure.com', '.api.powerplatform.com'].some((suffix) => host.endsWith(suffix))

export function webhookBody(address: string, message: string): WebhookBody {
  const { hostname: host, searchParams } = new URL(address)
  // Google Chat refuse tout champ inconnu.
  if (host === 'chat.googleapis.com') return json({ text: message })
  if (host === 'api.telegram.org') return json({ chat_id: searchParams.get('chat_id') ?? undefined, text: message })
  // ntfy afficherait le JSON tel quel.
  if (host === 'ntfy.sh') return { headers: { 'content-type': 'text/plain; charset=utf-8' }, body: message }
  if (isTeams(host))
    return json({
      type: 'message',
      attachments: [
        {
          contentType: 'application/vnd.microsoft.card.adaptive',
          contentUrl: null,
          content: {
            $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
            type: 'AdaptiveCard',
            version: '1.4',
            body: [{ type: 'TextBlock', text: message, wrap: true }],
          },
        },
      ],
    })
  // « text » est lu par Slack et Mattermost, « content » par Discord.
  return json({ text: message, content: message.slice(0, 1900), source: 'nkserv' })
}
