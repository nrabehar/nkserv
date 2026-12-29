import type { ApiToken } from '@/api/types'
import { useResource } from '@/hooks/useResource'

export type Summary = { connected: boolean; text: string }

const list = (values: string[] | undefined, empty: string): Summary => ({
  connected: !!values?.length,
  text: values?.length ? values.join(', ') : values ? empty : ' ',
})

/** L'état de chaque connexion, avec les mêmes adresses que les volets : le cache est partagé. */
export function useSummaries() {
  const forges = useResource<{ login: string; provider: string }[]>('/git/connections').data
  const registries = useResource<{ server: string }[]>('/registries').data
  const target = useResource<{ bucket: string } | null>('/backup-target').data
  const alerts = useResource<{ email: boolean; webhookHost: string | null }>('/alerts').data
  const tokens = useResource<ApiToken[]>('/tokens').data
  return {
    depots: list(
      forges?.map((forge) => `${forge.login} sur ${forge.provider === 'github' ? 'GitHub' : 'GitLab'}`),
      'Choisir un dépôt dans une liste, webhook posé tout seul',
    ),
    registres: list(
      registries?.map((registry) => registry.server),
      'Utiliser des images non publiques',
    ),
    sauvegardes: list(
      target === undefined ? undefined : target ? [target.bucket] : [],
      'Garder une copie hors du serveur, sur un stockage S3',
    ),
    alertes: list(
      alerts && [...(alerts.email ? ['E-mail'] : []), ...(alerts.webhookHost ? [alerts.webhookHost] : [])],
      'Être prévenu quand une application tombe',
    ),
    jetons: list(
      tokens?.map((token) => token.name),
      'Déployer depuis vos scripts',
    ),
  }
}
