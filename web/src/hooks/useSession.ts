import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect } from 'react'
import { ApiError, SESSION_LOST, api } from '../api/client.ts'
import type { Me } from '../api/types.ts'

const SESSION_KEY = ['session']
const REFRESH_MS = 8000

async function fetchSession(): Promise<Me | null> {
  try {
    return await api.get<Me>('/me')
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null
    throw error
  }
}

/** `me` vaut `undefined` pendant le chargement et `null` hors connexion. */
export function useSession() {
  const queryClient = useQueryClient()
  const { data, error, refetch } = useQuery({
    queryKey: SESSION_KEY,
    queryFn: fetchSession,
    refetchInterval: (query) => (query.state.data ? REFRESH_MS : false),
  })
  // Rien de ce que l'utilisateur précédent a chargé ne doit rester en mémoire.
  const signOut = useCallback(() => {
    queryClient.setQueryData(SESSION_KEY, null)
    queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== SESSION_KEY[0] })
  }, [queryClient])

  useEffect(() => {
    window.addEventListener(SESSION_LOST, signOut)
    return () => window.removeEventListener(SESSION_LOST, signOut)
  }, [signOut])

  return { me: data, error: error?.message, refresh: () => void refetch(), signOut }
}
