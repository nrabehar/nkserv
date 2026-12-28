import { CircleAlert } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

/** Réserve la place d'une page pendant son chargement, ou explique l'échec. */
export function Loading({ error, onRetry }: { error?: string; onRetry?: () => void }) {
  if (error)
    return (
      <Alert variant="destructive">
        <CircleAlert />
        <AlertTitle>Chargement impossible</AlertTitle>
        <AlertDescription>
          {error}
          {onRetry && (
            <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>
              Réessayer
            </Button>
          )}
        </AlertDescription>
      </Alert>
    )
  return (
    <div className="space-y-4" role="status" aria-label="Chargement">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  )
}
