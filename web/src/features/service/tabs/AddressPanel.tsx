import { ArrowRight, ExternalLink } from 'lucide-react'
import { Panel } from '@/components/common/Panel'
import { Button } from '@/components/ui/button'
import { href } from '@/hooks/useRoute'
import type { TabProps } from '../ServicePage.tsx'
import { AddDomainButton } from './AddDomainButton.tsx'

/** Sans domaine, rien n'est en ligne : l'ajout est proposé ici. */
export function AddressPanel({ service, reload }: Pick<TabProps, 'service' | 'reload'>) {
  return (
    <Panel
      title="Adresse publique"
      description={service.domains.length ? undefined : "Sans domaine, le service n'est pas accessible en ligne."}
      action={
        service.domains.length > 0 && (
          <Button variant="ghost" size="sm" render={<a href={href('service', service.id, 'domaines')} />} nativeButton={false}>
            Gérer <ArrowRight />
          </Button>
        )
      }
    >
      <div className="grid justify-items-start gap-3">
        {service.domains.map((domain) => (
          <a
            key={domain.id}
            href={domain.url}
            target="_blank"
            rel="noreferrer"
            className="flex max-w-full items-center gap-1.5 text-sm hover:underline"
          >
            <span className="truncate">{domain.url}</span>
            <ExternalLink className="text-muted-foreground size-3.5 shrink-0" />
          </a>
        ))}
        <AddDomainButton service={service} reload={reload} variant={service.domains.length ? 'outline' : 'default'} />
      </div>
    </Panel>
  )
}
