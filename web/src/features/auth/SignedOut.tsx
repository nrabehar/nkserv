import { Loading } from '@/components/common/Loading'
import { useResource } from '@/hooks/useResource'
import { LoginPage } from './LoginPage.tsx'
import { SetupPage } from './SetupPage.tsx'

/** Une installation neuve n'a pas encore de compte : on le crée au lieu de se connecter. */
export function SignedOut({ onDone }: { onDone: () => void }) {
  const { data, error, reload } = useResource<{ needed: boolean }>('/setup')
  if (!data) return <Loading error={error} onRetry={reload} />
  return data.needed ? <SetupPage onDone={onDone} /> : <LoginPage onLogin={onDone} />
}
