import { useEffect, useState } from 'react'
import { api } from '@/api/client'

type State = { branches: string[]; defaultBranch: string | null; error: string; loading: boolean }

const EMPTY: State = { branches: [], defaultBranch: null, error: '', loading: false }
const ADDRESS = /^https?:\/\/[^/\s]+\/\S+/

/** Interroge le dépôt dès que son adresse ressemble à une adresse complète. */
export function useBranches(url: string, token: string, connectionId = ''): State {
  const key = ADDRESS.test(url) ? `${url} ${token} ${connectionId}` : ''
  const [result, setResult] = useState<State & { key: string }>({ ...EMPTY, key: '' })
  useEffect(() => {
    if (!key) return
    let cancelled = false
    const timer = setTimeout(async () => {
      setResult({ ...EMPTY, key, loading: true })
      try {
        const found = await api.post<Pick<State, 'branches' | 'defaultBranch'>>('/git/branches', {
          url,
          token: token || undefined,
          connectionId: connectionId || undefined,
        })
        if (!cancelled) setResult({ ...EMPTY, ...found, key })
      } catch (error) {
        if (!cancelled) setResult({ ...EMPTY, key, error: (error as Error).message })
      }
    }, 500)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [key, url, token, connectionId])
  // Le résultat d'une ancienne adresse ne vaut pas pour la nouvelle.
  if (!key) return EMPTY
  return result.key === key ? result : { ...EMPTY, loading: true }
}
