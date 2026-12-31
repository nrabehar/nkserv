import { ChevronRight, Dices } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import type { Domain } from '@/api/types'
import { Form, SelectInput, SubmitButton, SwitchInput, TextInput } from '@/components/common/Form'
import { PasteButton } from '@/components/common/PasteButton'
import { Button } from '@/components/ui/button'
import { notify } from '@/lib/feedback'
import type { TabProps } from '../ServicePage.tsx'

type Props = Pick<TabProps, 'service' | 'reload'> & { domain?: Domain; done: () => void }

/** Une route : quelle adresse, vers quel conteneur et quel port. Le proxy l'applique sans redéploiement. */
export function DomainForm({ service, reload, domain, done }: Props) {
  const { targets } = service
  const [hostname, setHostname] = useState('')
  const front = targets.find((target) => target.front) ?? targets[0]
  const [unit, setUnit] = useState(domain?.unit ?? front?.name ?? service.name)
  const portOf = (name: string) => (targets.length ? targets.find((target) => target.name === name)?.port : service.config.port)
  // Le champ montre toujours le port qui recevra les visiteurs.
  const [port, setPort] = useState(String(domain?.port ?? portOf(unit) ?? ''))
  const choose = (name: string) => {
    setUnit(name)
    setPort(String(portOf(name) ?? ''))
  }
  const [https, setHttps] = useState(domain?.https ?? true)
  const [stripPath, setStripPath] = useState(domain?.stripPath ?? false)

  return (
    <Form
      onSubmit={async (values) => {
        const route = {
          unit: targets.length ? unit : undefined,
          // Le port habituel n'est pas figé : l'adresse suit ses changements.
          port: Number(port) === portOf(unit) ? null : Number(port),
          path: values.path,
          internalPath: values.internalPath,
          stripPath,
          https,
        }
        if (domain) await api.put(`/domains/${domain.id}`, route)
        else await api.post(`/services/${service.id}/domains`, { ...route, hostname })
        done()
        notify(domain ? 'Adresse enregistrée' : 'Adresse ajoutée')
        await reload()
      }}
    >
      {!domain && (
        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-end gap-2">
          <TextInput
            autoFocus
            label="Nom de domaine"
            placeholder="www.exemple.com"
            value={hostname}
            onChange={(event) => setHostname(event.target.value)}
            required
          />
          <PasteButton onPaste={(text) => setHostname(text.replace(/^https?:\/\//, '').replace(/\/.*$/, ''))} />
          <Button
            type="button"
            variant="outline"
            className="h-9"
            onClick={() => setHostname(`${service.name}-${crypto.randomUUID().slice(0, 8)}.${service.domainSuffix}`)}
          >
            <Dices /> Générer
          </Button>
        </div>
      )}
      {targets.length > 1 && (
        <SelectInput
          label="Conteneur qui reçoit les visiteurs"
          options={targets.map((target) => ({ value: target.name, label: target.name }))}
          value={unit}
          onValueChange={choose}
        />
      )}
      <details className="group rounded-lg border" open={!!domain || !port}>
        <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-medium">
          <ChevronRight className="text-muted-foreground size-4 transition-transform group-open:rotate-90" />
          Avancé
          <span className="text-muted-foreground ml-auto text-xs font-normal">
            {[port && `Port ${port}`, https ? 'HTTPS' : 'HTTP'].filter(Boolean).join(' · ')}
          </span>
        </summary>
        <div className="grid gap-4 border-t p-3">
          <TextInput
            label="Port du conteneur"
            inputMode="numeric"
            value={port}
            placeholder="3000"
            onChange={(event) => setPort(event.target.value.replace(/\D/g, '').slice(0, 5))}
            required
          />
          <TextInput label="Chemin" name="path" defaultValue={domain?.path ?? '/'} />
          <TextInput
            label="Chemin interne"
            name="internalPath"
            defaultValue={domain?.internalPath ?? '/'}
            hint="Le chemin où l'application attend les requêtes."
          />
          <SwitchInput
            label="Retirer le chemin public"
            hint="/api/clients arrive à l'application comme /clients."
            checked={stripPath}
            onCheckedChange={setStripPath}
          />
          <SwitchInput label="HTTPS" hint="Certificat obtenu et renouvelé seul." checked={https} onCheckedChange={setHttps} />
        </div>
      </details>
      <SubmitButton className="justify-self-end">{domain ? 'Enregistrer' : 'Ajouter'}</SubmitButton>
    </Form>
  )
}
