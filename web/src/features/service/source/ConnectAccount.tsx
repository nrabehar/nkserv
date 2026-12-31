import { GithubConnect } from '@/features/account/GithubConnect'
import { TokenConnect } from '@/features/account/TokenConnect'
import type { ServiceDetail } from '@/api/types'
import type { RepositoryOrigin } from './origins.ts'

/** Aucun compte connecté : on le connecte ici, et on revient sur ce service. */
export function ConnectAccount({ service, repository }: { service: ServiceDetail; repository: RepositoryOrigin }) {
  if (repository.origin === 'github') return <GithubConnect returnTo={`service/${service.id}`} />
  return <TokenConnect provider="gitlab" onConnected={repository.reload} />
}
