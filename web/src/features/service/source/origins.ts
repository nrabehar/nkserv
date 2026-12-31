import { useState } from 'react'
import type { ServiceDetail } from '@/api/types'
import { useResource } from '@/hooks/useResource'

export type Connection = {
  id: string
  provider: 'github' | 'gitlab'
  baseUrl: string
  login: string
  appName: string
  app: boolean
}
export type Origin = 'github' | 'gitlab' | 'url'

export const bare = (url: string) => url.replace(/\.git$/, '')

/** Le compte connecté d'où vient le dépôt déjà enregistré. */
function savedConnection(service: ServiceDetail, connections: Connection[]): Connection | undefined {
  const linked = connections.find((entry) => entry.id === service.connectionId)
  if (linked || !service.config.url || !URL.canParse(service.config.url)) return linked
  const { host, pathname } = new URL(service.config.url)
  const near = connections.filter((entry) => new URL(entry.baseUrl).host === host)
  const owner = pathname.split('/')[1]?.toLowerCase()
  return near.find((entry) => entry.login.toLowerCase() === owner) ?? near.find((entry) => !entry.app)
}

/** D'où vient le dépôt : un compte connecté, ou une adresse. Un nouveau service propose GitHub. */
export function useOrigin(service: ServiceDetail) {
  const { data: connections, error, reload } = useResource<Connection[]>('/git/connections')
  const [picked, setOrigin] = useState<Origin>()
  const saved = connections && savedConnection(service, connections)
  const origin = picked ?? saved?.provider ?? (service.config.url ? 'url' : 'github')
  return { connections, error, reload, saved, origin, setOrigin }
}

/** Refuse un envoi parti avant que le dépôt ait donné ses branches. */
export function requireRepository(values: Record<string, string>) {
  if (!values.url) throw new Error('Choisissez un dépôt')
  if (!values.branch) throw new Error('Choisissez une branche, ou attendez la fin de leur lecture')
}

export type RepositoryOrigin = ReturnType<typeof useOrigin>
