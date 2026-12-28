import { ExternalLink, MoreHorizontal, Play, Rocket, RotateCw, Square } from 'lucide-react'
import { api } from '@/api/client'
import type { ServiceDetail } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { CopyButton } from '@/components/common/CopyButton'
import { PageHeader } from '@/components/common/PageHeader'
import { StatusBadge } from '@/components/common/StatusBadge'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { href, navigate } from '@/hooks/useRoute'
import { runAction } from '@/lib/feedback'
import { KIND_LABELS } from '@/lib/labels'
import { isRunning, mainDomain } from './service-state.ts'

type Props = { service: ServiceDetail; projectName?: string; reload: () => Promise<void> }

export function ServiceHeader({ service, projectName, reload }: Props) {
  const domain = mainDomain(service)
  const running = isRunning(service)
  const request = async (action: 'start' | 'stop' | 'restart', success: string) => {
    await runAction(() => api.post(`/services/${service.id}/${action}`), success)
    await reload()
  }
  const stop = async () => {
    const accepted = await confirm({
      title: `Arrêter ${service.name} ?`,
      description: "Le site ne répondra plus jusqu'au redémarrage. Les données sont conservées.",
      actionLabel: 'Arrêter',
      destructive: true,
    })
    if (accepted) await request('stop', 'Service arrêté')
  }
  const deploy = async () => {
    let deployment = ''
    const done = await runAction(async () => {
      deployment = (await api.post<{ id: string }>(`/services/${service.id}/deploy`)).id
    }, 'Déploiement lancé')
    await reload()
    if (done) navigate('service', service.id, 'deploiements', deployment)
  }
  return (
    <div className="space-y-3">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink href={href()}>Projets</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          {projectName && (
            <>
              <BreadcrumbItem>{projectName}</BreadcrumbItem>
              <BreadcrumbSeparator />
            </>
          )}
          <BreadcrumbItem>
            <BreadcrumbPage>{service.name}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <PageHeader
        title={service.name}
        description={
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <StatusBadge status={service.state} />
            <span>{KIND_LABELS[service.kind]}</span>
            {domain && (
              <span className="flex min-w-0 items-center gap-1">
                <a
                  href={domain.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-foreground flex min-w-0 items-center gap-1 hover:underline"
                >
                  <span className="truncate">{domain.hostname}</span>
                  <ExternalLink className="size-3.5 shrink-0" />
                </a>
                <CopyButton value={domain.url} label="Copier l'adresse" />
              </span>
            )}
          </div>
        }
        actions={
          <>
            {!running && service.currentDeployment && (
              <Button variant="outline" onClick={() => request('start', 'Service démarré')}>
                <Play /> Démarrer
              </Button>
            )}
            <Button onClick={deploy}>
              <Rocket /> Déployer
            </Button>
            {running && (
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="Autres actions" />}>
                  <MoreHorizontal />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuItem onClick={() => request('restart', 'Service redémarré')}>
                    <RotateCw /> Redémarrer
                  </DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onClick={stop}>
                    <Square /> Arrêter
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </>
        }
      />
    </div>
  )
}
