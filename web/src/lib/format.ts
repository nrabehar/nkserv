export const formatNumber = (value: number, digits = 1) => value.toLocaleString('fr-FR', { maximumFractionDigits: digits })

/** La plateforme compte en ariary. Les centimes ne servent qu'aux très petits montants. */
export const CURRENCY = 'Ar'

export function formatMoney(value: number, digits = 2): string {
  const maximumFractionDigits = Math.abs(value) >= 100 ? 0 : Math.min(digits, 2)
  return `${value.toLocaleString('fr-FR', { maximumFractionDigits })} ${CURRENCY}`
}

export const formatMb = (value: number) => (value >= 1024 ? `${formatNumber(value / 1024)} Go` : `${formatNumber(value, 0)} Mo`)

export const formatBytes = (bytes: number) =>
  bytes >= 1048576 ? formatMb(bytes / 1048576) : `${formatNumber(bytes / 1024, 0)} Ko`

export const formatRate = (bytes: number) => (bytes < 1024 ? `${formatNumber(bytes, 0)} o/s` : `${formatBytes(bytes)}/s`)

export const formatShare = (value: number, max: number) =>
  value > 0 && value / max < 0.005 ? '< 1 %' : `${Math.round((max > 0 ? value / max : 0) * 100)} %`

export function formatDuration(from: string, to: string): string {
  const seconds = Math.max(Math.round((new Date(to).getTime() - new Date(from).getTime()) / 1000), 0)
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`
}

export const formatDay = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { dateStyle: 'long' })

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
