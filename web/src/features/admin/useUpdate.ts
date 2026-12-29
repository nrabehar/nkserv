import { useQuery } from '@tanstack/react-query'
import { api } from '@/api/client'

export type UpdateState = {
  current: string
  source: string
  hasToken: boolean
  canApply: boolean
  available: boolean
  latest: string | null
  checkedAt: string | null
  error: string | null
  progress: { state: 'demandée' | 'en cours' | 'réussie' | 'échouée'; version: string; message?: string; at?: string } | null
}

export const UPDATE_PATH = '/admin/update'
const running = (state?: UpdateState) => ['demandée', 'en cours'].includes(state?.progress?.state ?? '')

/** Suivi de près pendant une installation, de loin le reste du temps. */
export function useUpdate(admin: boolean) {
  return useQuery({
    queryKey: [UPDATE_PATH],
    queryFn: () => api.get<UpdateState>(UPDATE_PATH),
    enabled: admin,
    refetchInterval: (query) => (running(query.state.data) ? 3000 : 600_000),
  }).data
}
