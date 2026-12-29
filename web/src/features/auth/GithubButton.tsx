import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'

const REFUSALS: Record<string, string> = {
  inconnue: 'Aucun compte nkserv avec l’adresse vérifiée de ce compte GitHub.',
  double: 'Ce compte a la double authentification : utilisez le mot de passe et le code.',
  refusee: 'La connexion avec GitHub n’a pas abouti.',
}

export const githubRefusal = () => REFUSALS[new URLSearchParams(window.location.search).get('connexion') ?? ''] ?? ''

export function GithubButton() {
  const { data } = useResource<{ github: boolean }>('/auth/providers')
  if (!data?.github) return null
  return (
    <Button variant="outline" size="lg" className="w-full" render={<a href="/api/auth/github" />} nativeButton={false}>
      Continuer avec GitHub
    </Button>
  )
}
