import { useState } from 'react'
import { api } from '@/api/client'
import { DialogButton } from '@/components/common/DialogButton'
import { Form, SubmitButton, TextInput } from '@/components/common/Form'
import { Loading } from '@/components/common/Loading'
import { Panel } from '@/components/common/Panel'
import { Row, SettingList } from '@/components/common/SettingRow'
import { Switch } from '@/components/ui/switch'
import { useResource } from '@/hooks/useResource'
import { notify, runAction } from '@/lib/feedback'

type Address = {
  url: string
  appsDomain: string
  serverIp: string | null
  domain: string
  pending: boolean
  email: string
  closeDirect: boolean
  viaDomain: boolean
}

export function AddressTab() {
  const { data, error, reload } = useResource<Address>('/admin/address')
  if (!data) return <Loading error={error} onRetry={reload} />
  return (
    <div className="space-y-4">
      <Panel
        title={data.url}
        description={
          data.pending
            ? `${data.domain} prendra le relais après la bascule depuis Dokploy`
            : `Applications sous *.${data.appsDomain}`
        }
        action={
          <DialogButton variant="default" label={data.domain ? 'Changer de domaine' : 'Mettre mon domaine'} title="Votre domaine">
            {(close) => (
              <DomainForm
                address={data}
                onSaved={async () => {
                  close()
                  await reload()
                }}
              />
            )}
          </DialogButton>
        }
      />
      {data.domain && !data.pending && (
        <SettingList>
          <Row
            title="Accès par adresse IP"
            summary={data.closeDirect ? 'Fermé' : data.viaDomain ? 'Ouvert' : 'Ouvrez nkserv par son domaine pour le fermer'}
          >
            <Switch
              aria-label="Fermer l'accès par adresse IP"
              checked={!data.closeDirect}
              disabled={!data.viaDomain}
              onCheckedChange={(open) =>
                void runAction(
                  async () => {
                    await api.put('/admin/address/direct', { closed: !open })
                    await reload()
                  },
                  open ? 'Accès rouvert' : 'Accès fermé',
                )
              }
            />
          </Row>
        </SettingList>
      )}
    </div>
  )
}

/** Les deux enregistrements DNS se déduisent de ce qui est saisi : il n'y a qu'à les recopier. */
function DomainForm({ address, onSaved }: { address: Address; onSaved: () => Promise<void> }) {
  const [domain, setDomain] = useState(address.domain)
  const [apps, setApps] = useState(address.domain ? address.appsDomain : '')
  const proposed = apps || (domain.includes('.') ? `apps.${domain.split('.').slice(-2).join('.')}` : '')
  const ip = address.serverIp ?? 'adresse IP du serveur'
  return (
    <Form
      onSubmit={async (values) => {
        const { url, pending } = await api.put<{ url: string; pending: boolean }>('/admin/address', {
          ...values,
          appsDomain: proposed,
        })
        if (pending) {
          notify('Domaine enregistré. Il servira après la bascule depuis Dokploy.')
          return onSaved()
        }
        notify('Domaine enregistré. Le certificat arrive dans une minute.')
        setTimeout(() => window.location.assign(`${url}/#/admin/domaine`), 8000)
      }}
    >
      <TextInput
        label="Domaine de nkserv"
        name="domain"
        placeholder="nkserv.exemple.org"
        value={domain}
        onChange={(event) => setDomain(event.target.value.trim())}
        required
      />
      <TextInput
        label="Domaine des applications"
        value={apps}
        placeholder={proposed || 'apps.exemple.org'}
        onChange={(event) => setApps(event.target.value.trim())}
      />
      <TextInput label="E-mail pour les certificats" name="email" type="email" defaultValue={address.email} required />
      <div className="grid gap-1 rounded-lg border p-3 text-sm">
        <p className="text-muted-foreground text-xs">À créer chez le vendeur de votre domaine, puis Enregistrer</p>
        {[domain || 'nkserv.exemple.org', `*.${proposed || 'apps.exemple.org'}`].map((name) => (
          <p key={name} className="grid grid-cols-[2rem_minmax(0,1fr)_auto] gap-2 font-mono text-xs">
            <span>A</span>
            <span className="break-all">{name}</span>
            <span>{ip}</span>
          </p>
        ))}
      </div>
      <SubmitButton className="justify-self-end">Enregistrer</SubmitButton>
    </Form>
  )
}
