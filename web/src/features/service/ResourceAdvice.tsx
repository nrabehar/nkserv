import { Gauge } from 'lucide-react'
import { api } from '@/api/client'
import type { ServiceDetail } from '@/api/types'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { runAction } from '@/lib/feedback'
import { formatMb, formatNumber } from '@/lib/format'

export function ResourceAdvice({ service, reload }: { service: ServiceDetail; reload: () => Promise<unknown> }) {
  const { advice } = service
  if (!advice) return null
  const size = (cpu: number, memoryMb: number) => `${formatNumber(cpu, 2)} cœur et ${formatMb(memoryMb)}`
  const apply = () =>
    runAction(async () => {
      await api.patch(`/services/${service.id}`, { cpu: advice.cpu, memoryMb: advice.memoryMb })
      await api.post(`/services/${service.id}/deploy`, {})
      await reload()
    }, 'Nouvelle taille en cours de déploiement')
  return (
    <Alert className="@3xl:col-span-2">
      <Gauge />
      <AlertTitle>{advice.reason === 'manque' ? 'Ce service manque de ressources' : 'Ce service est surdimensionné'}</AlertTitle>
      <AlertDescription className="grid gap-3">
        <p>
          Pic mesuré : {formatMb(advice.memoryPeakMb)} de mémoire et {formatNumber(advice.cpuUsed, 2)} cœur. Passer de{' '}
          {size(service.cpu, service.memoryMb)} à {size(advice.cpu, advice.memoryMb)}
          {service.replicas > 1 ? ' par instance' : ''}.
        </p>
        {service.access === 'owner' && (
          <Button size="sm" className="justify-self-start" onClick={apply}>
            Appliquer et redéployer
          </Button>
        )}
      </AlertDescription>
    </Alert>
  )
}
