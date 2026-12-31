import { TriangleAlert } from 'lucide-react'
import { Component, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { EmptyState } from './EmptyState.tsx'

/** Une page qui échoue laisse le menu et les autres pages utilisables. Aller sur une autre page efface l'erreur. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed?: string }> {
  state: { failed?: string } = {}

  static getDerivedStateFromError() {
    return { failed: window.location.hash }
  }

  render() {
    if (this.state.failed !== window.location.hash) return this.props.children
    return (
      <EmptyState
        icon={TriangleAlert}
        title="Cette page n’a pas pu s’afficher"
        description="Le reste de l’interface fonctionne, et vos services ne sont pas touchés."
      >
        <Button onClick={() => window.location.reload()}>Recharger</Button>
      </EmptyState>
    )
  }
}
