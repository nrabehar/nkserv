import { ExternalLink, Trash2 } from 'lucide-react'
import { api } from '@/api/client'
import type { Domain } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { Form, SubmitButton, TextInput } from '@/components/common/Form'
import { Panel } from '@/components/common/Panel'
import { SecretValue } from '@/components/common/SecretValue'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { notify, runAction } from '@/lib/feedback'
import type { TabProps } from '../ServicePage.tsx'

export function DomainsTab({ service, reload }: TabProps) {
  return (
    <div className="space-y-4">
      <Panel title="Domaines" description="Les adresses qui mènent à ce service.">
        <ul className="divide-y">
          {service.domains.map((domain) => (
            <DomainRow key={domain.id} domain={domain} reload={reload} />
          ))}
          {!service.domains.length && (
            <li className="text-muted-foreground py-4 text-sm">Ce service n'a pas d'adresse publique.</li>
          )}
        </ul>
      </Panel>
      <Panel title="Ajouter un domaine" description="Vous prouverez qu'il vous appartient avec un enregistrement DNS.">
        <Form
          resetOnSuccess
          className="sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
          onSubmit={async (values) => {
            await api.post(`/services/${service.id}/domains`, values)
            await reload()
            notify('Domaine ajouté. Créez maintenant son enregistrement DNS.')
          }}
        >
          <TextInput label="Nom de domaine" name="hostname" placeholder="www.exemple.com" required />
          <SubmitButton className="h-9">Ajouter</SubmitButton>
        </Form>
      </Panel>
    </div>
  )
}

function DomainRow({ domain, reload }: { domain: Domain; reload: () => Promise<void> }) {
  const verify = async () => {
    await runAction(() => api.post(`/domains/${domain.id}/verify`), 'Domaine vérifié')
    await reload()
  }
  const remove = async () => {
    const accepted = await confirm({
      title: `Retirer ${domain.hostname} ?`,
      description: 'Cette adresse ne mènera plus au service.',
      actionLabel: 'Retirer',
      destructive: true,
    })
    if (!accepted) return
    await runAction(() => api.delete(`/domains/${domain.id}`), 'Domaine retiré')
    await reload()
  }
  return (
    <li className="grid gap-3 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-3">
        <a
          href={domain.url}
          target="_blank"
          rel="noreferrer"
          className="flex min-w-0 items-center gap-1.5 font-medium hover:underline"
        >
          <span className="truncate">{domain.hostname}</span>
          <ExternalLink className="text-muted-foreground size-3.5 shrink-0" />
        </a>
        <StatusBadge status={domain.verified ? 'verified' : 'unverified'} />
        {domain.platform && <span className="text-muted-foreground text-xs">Fourni par nkserv</span>}
        <div className="ml-auto flex gap-1">
          {!domain.verified && (
            <Button variant="outline" size="sm" onClick={verify}>
              Vérifier
            </Button>
          )}
          {!domain.platform && (
            <Button variant="ghost" size="icon-sm" aria-label={`Retirer ${domain.hostname}`} onClick={remove}>
              <Trash2 />
            </Button>
          )}
        </div>
      </div>
      {domain.record && (
        <div className="bg-muted/40 grid gap-2 rounded-lg border p-3 text-sm">
          <p>Chez votre fournisseur DNS, créez un enregistrement TXT, puis cliquez sur « Vérifier ».</p>
          <span className="text-muted-foreground text-xs">Nom</span>
          <SecretValue value={domain.record.name} label="Nom de l'enregistrement" />
          <span className="text-muted-foreground text-xs">Valeur</span>
          <SecretValue value={domain.record.value} label="Valeur de l'enregistrement" />
        </div>
      )}
    </li>
  )
}
