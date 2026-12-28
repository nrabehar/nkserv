export const formatNumber = (value: number, digits = 1) => value.toLocaleString('fr-FR', { maximumFractionDigits: digits })

export const formatMoney = (value: number, digits = 2) =>
  value.toLocaleString('fr-FR', {
    style: 'currency',
    currency: 'USD',
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })

export const formatMb = (value: number) => (value >= 1024 ? `${formatNumber(value / 1024)} Go` : `${formatNumber(value, 0)} Mo`)

export const formatDate = (iso: string) => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['day', 86_400],
  ['hour', 3600],
  ['minute', 60],
]
const relative = new Intl.RelativeTimeFormat('fr-FR', { numeric: 'auto' })

export function formatAgo(iso: string, now = Date.now()): string {
  const seconds = (new Date(iso).getTime() - now) / 1000
  for (const [unit, size] of UNITS) if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit)
  return "à l'instant"
}
