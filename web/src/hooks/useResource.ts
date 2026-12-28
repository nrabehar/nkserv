import { useQuery } from '@tanstack/react-query'
import { useCallback } from 'react'
import { api } from '../api/client.ts'

/** Charge une ressource de l'API et la rafraîchit tant que l'onglet est visible. */
export function useResource<T>(path: string, refreshMs?: number) {
  const { data, error, refetch } = useQuery({
    queryKey: [path],
    queryFn: () => api.get<T>(path),
    refetchInterval: refreshMs ?? false,
  })
  const reload = useCallback(async () => {
    await refetch()
  }, [refetch])
  return { data, error: error?.message, reload }
}
