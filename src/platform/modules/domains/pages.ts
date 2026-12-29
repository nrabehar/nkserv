// Pages servies aux visiteurs à la place d'un site en maintenance ou en cours de réveil.
export const MAINTENANCE_DEFAULTS = { title: 'Maintenance en cours', message: 'Le site revient bientôt.' }

const escape = (text: string) => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`)

const page = (
  title: string,
  message: string,
  head = '',
) => `<!doctype html><html lang="fr"><meta charset="utf-8">${head}<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title><body style="font-family:system-ui;display:grid;place-items:center;min-height:100vh;margin:0">
<main style="text-align:center;padding:1rem;max-width:32rem"><h1>${escape(title)}</h1><p style="white-space:pre-line">${escape(message)}</p></main>`

export const maintenancePage = (title?: string | null, message?: string | null) =>
  page(title || MAINTENANCE_DEFAULTS.title, message || MAINTENANCE_DEFAULTS.message)

export const WAKING_PAGE = page(
  'Démarrage en cours',
  'La page se recharge toute seule.',
  '<meta http-equiv="refresh" content="3">',
)
