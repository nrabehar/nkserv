import { ExternalLink, Globe, ShieldCheck, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import type { Domain } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { DialogButton } from '@/components/common/DialogButton'
import { byText, ListView } from '@/components/common/ListView'
import { FileButton } from '@/components/common/FileButton'
import { Form, SubmitButton, TextArea } from '@/components/common/Form'
import { SecretValue } from '@/components/common/SecretValue'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { notify, runAction } from '@/lib/feedback'
import { formatDate } from '@/lib/format'
import type { TabProps } from '../ServicePage.tsx'
import { SettingList } from '@/components/common/SettingRow'
import { AddDomainButton } from './AddDomainButton.tsx'
import { DomainForm } from './DomainDialog.tsx'
import { Maintenance, Protection, Redirects } from './VisitorOptions.tsx'

export function DomainsTab({ service, reload }: TabProps) {
  return (
    <div className="flex flex-1 flex-col gap-4">
      <p className="text-muted-foreground text-sm">Aucun port n'est ouvert sur le serveur : le proxy mène au conteneur.</p>
      <ListView
        bare
        compact
        items={service.domains}
        itemKey={(domain) => domain.id}
        search={(domain) => `${domain.hostname} ${domain.path} ${domain.unit ?? ''}`}
        empty={{
          icon: Globe,
          title: "Ce service n'a pas d'adresse publique",
          description: service.configured
            ? undefined
            : 'Une adresse sera créée dès que la source est choisie. Vous pourrez y ajouter votre domaine.',
        }}
        actions={<AddDomainButton service={service} reload={reload} />}
        filters={[
          {
            label: 'Vérification',
            options: [
              { value: 'oui', label: 'Vérifiés' },
              { value: 'non', label: 'À vérifier' },
            ],
            match: (domain, value) => domain.verified === (value === 'oui'),
          },
        ]}
        sorts={[{ label: 'Par adresse', compare: byText((domain) => domain.hostname) }]}
      >
        {(shown) => (
          <ul className="grid gap-3 p-px @3xl:grid-cols-2 @7xl:grid-cols-3">
            {shown.map((domain) => (
              <DomainCard key={domain.id} domain={domain} service={service} reload={reload} />
            ))}
          </ul>
        )}
      </ListView>
      {service.domains.length > 0 && (
        <>
          <h2 className="pt-2 text-sm font-medium">Accès des visiteurs</h2>
          <SettingList>
            <Maintenance service={service} reload={reload} />
            <Redirects service={service} reload={reload} />
            {service.protection !== undefined && <Protection service={service} reload={reload} />}
          </SettingList>
        </>
      )}
    </div>
  )
}

type RowProps = { domain: Domain; service: TabProps['service']; reload: () => Promise<void> }

function DomainCard({ domain, service, reload }: RowProps) {
  const owner = service.access === 'owner'
  const main = service.mainDomain === domain.id
  const port = domain.port ?? service.targets.find((target) => target.name === domain.unit)?.port ?? service.config.port
  const toggle = async (enabled: boolean) => {
    await runAction(() => api.put(`/domains/${domain.id}`, { enabled }), enabled ? 'Adresse activée' : 'Adresse coupée')
    await reload()
  }
  const setMain = async () => {
    await runAction(
      () => api.put(`/services/${service.id}/main-domain`, { domainId: main ? null : domain.id }),
      main ? 'Redirection retirée' : 'Les autres adresses redirigent ici',
    )
    await reload()
  }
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
  // Le fichier Compose a pu changer depuis l'ajout du domaine.
  const lost = !!domain.unit && !service.targets.some((target) => target.name === domain.unit)
  const badges = [
    domain.unit && `Vers ${domain.unit}`,
    lost && 'Conteneur absent du fichier',
    port ? `Port ${port}` : 'Aucun port',
    `Chemin ${domain.path}`,
    domain.https ? 'HTTPS' : 'HTTP',
    domain.https && (domain.certificateExpiresAt ? 'Votre certificat' : 'Certificat automatique'),
    domain.platform && 'Fourni par nkserv',
  ].filter(Boolean)
  return (
    <li className="bg-card ring-foreground/10 grid content-start gap-3 rounded-xl p-4 ring-1">
      <div className="flex items-center gap-2">
        <a
          href={domain.url}
          target="_blank"
          rel="noreferrer"
          className="flex min-w-0 items-center gap-1.5 font-medium hover:underline"
        >
          <span className="truncate">{domain.hostname}</span>
          <ExternalLink className="text-muted-foreground size-3.5 shrink-0" />
        </a>
        <Switch
          className="ml-auto"
          aria-label={`Adresse ${domain.hostname} active`}
          checked={domain.enabled}
          disabled={!owner}
          onCheckedChange={(enabled) => void toggle(enabled)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusBadge status={domain.verified ? 'verified' : 'unverified'} />
        {badges.map((badge) => (
          <span key={String(badge)} className="bg-muted rounded-full px-2 py-0.5 text-xs">
            {badge}
          </span>
        ))}
      </div>
      {owner && (
        <div className="flex flex-wrap items-center gap-1">
          <DialogButton label="Modifier" title={`Modifier ${domain.hostname}`}>
            {(close) => <DomainForm service={service} reload={reload} domain={domain} done={close} />}
          </DialogButton>
          {!domain.verified && (
            <Button variant="outline" size="sm" onClick={verify}>
              Vérifier
            </Button>
          )}
          {!domain.platform && (
            <DialogButton
              variant="ghost"
              label={
                <>
                  <ShieldCheck /> Certificat
                </>
              }
              title={`Certificat de ${domain.hostname}`}
            >
              <Certificate domain={domain} reload={reload} />
            </DialogButton>
          )}
          {domain.verified && service.domains.length > 1 && (
            <Button variant={main ? 'secondary' : 'ghost'} size="sm" aria-pressed={main} onClick={setMain}>
              {main ? 'Adresse principale' : 'Rediriger ici'}
            </Button>
          )}
          <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label={`Retirer ${domain.hostname}`} onClick={remove}>
            <Trash2 />
          </Button>
        </div>
      )}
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

/** Sans certificat fourni, Let's Encrypt en obtient un et le renouvelle. */
function Certificate({ domain, reload }: Pick<RowProps, 'domain' | 'reload'>) {
  const [chain, setChain] = useState('')
  const [key, setKey] = useState('')
  const remove = async () => {
    await runAction(() => api.delete(`/domains/${domain.id}/certificate`), 'Certificat retiré')
    await reload()
  }
  return (
    <div className="grid gap-3 text-sm">
      {domain.certificateExpiresAt ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p>Votre certificat expire le {formatDate(domain.certificateExpiresAt)}.</p>
          <Button variant="ghost" size="sm" onClick={remove}>
            Revenir au certificat automatique
          </Button>
        </div>
      ) : (
        <p className="text-muted-foreground">
          Le certificat est obtenu automatiquement. Importez le vôtre seulement si votre organisation vous en fournit un.
        </p>
      )}
      <Form
        onSubmit={async () => {
          await api.put(`/domains/${domain.id}/certificate`, { certificate: chain, key })
          notify('Certificat installé')
          setChain('')
          setKey('')
          await reload()
        }}
      >
        <div className="flex flex-wrap gap-2">
          <FileButton accept=".pem,.crt,.cer" onText={setChain}>
            Choisir le certificat
          </FileButton>
          <FileButton accept=".pem,.key" onText={setKey}>
            Choisir la clé privée
          </FileButton>
        </div>
        <TextArea
          label="Certificat et chaîne, au format PEM"
          value={chain}
          onChange={(event) => setChain(event.target.value)}
          className="min-h-24"
          required
        />
        <p className="text-muted-foreground text-xs">{key ? 'Clé privée chargée.' : 'Clé privée à choisir.'}</p>
        <SubmitButton className="justify-self-end" disabled={!chain || !key}>
          Installer
        </SubmitButton>
      </Form>
    </div>
  )
}
