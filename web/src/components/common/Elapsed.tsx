import { useNow } from '@/hooks/useNow'

const two = (value: number) => String(value).padStart(2, '0')

/** Le temps passé depuis une date, seconde par seconde : 01:24. */
export function Elapsed({ since }: { since: string }) {
  const seconds = Math.max(0, Math.floor((useNow() - Date.parse(since)) / 1000))
  return <span className="tabular-nums">{`${two(Math.floor(seconds / 60))}:${two(seconds % 60)}`}</span>
}
