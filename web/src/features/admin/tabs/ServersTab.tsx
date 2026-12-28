import { TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import type { Server } from '@/api/types'
import { CapacityBar } from '@/components/common/CapacityBar'
import { Form, SlugInput, SubmitButton } from '@/components/common/Form'
import { Panel } from '@/components/common/Panel'
import { SecretValue } from '@/components/common/SecretValue'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { formatMb, formatNumber } from '@/lib/format'

export function ServersTab({ servers, reload }: { servers: Server[]; reload: () => Promise<void> }) {
  const [token, setToken] = useState('')
  return (
    <div className="space-y-4">
      {servers.map((server) => (
        <ServerPanel key={server.id} server={server} />
      ))}
      <Panel title="Ajouter un serveur">
        <div className="grid gap-4">
          <Form
            resetOnSuccess
            className="sm:grid-cols-[minmax(0,20rem)_auto] sm:items-start sm:justify-start"
            onSubmit={async (values) => {
              setToken((await api.post<{ token: string }>('/admin/servers', values)).token)
              await reload()
            }}
          >
            <SlugInput />
            <SubmitButton className="h-9 sm:mt-5.5">Ajouter un serveur</SubmitButton>
          </Form>
          {token && (
            <Alert>
              <AlertTitle>Jeton de l'agent</AlertTitle>
              <AlertDescription>
                Copiez-le maintenant, il ne sera plus affiché.
                <SecretValue value={token} label="Jeton de l'agent" />
              </AlertDescription>
            </Alert>
          )}
        </div>
      </Panel>
    </div>
  )
}

function ServerPanel({ server: { name, online, info, reservedMb, warnings } }: { server: Server }) {
  return (
    <Panel
      title={name}
      description={
        info.docker
          ? `Docker ${info.docker}, ${formatNumber(info.cpus)} cœurs, ${formatMb(info.memoryMb)}`
          : "L'agent n'a pas encore répondu."
      }
      action={<StatusBadge status={online ? 'online' : 'offline'} />}
    >
      {info.docker && (
        <div className="grid gap-4">
          <CapacityBar
            title="Mémoire réservée par les applications"
            segments={[{ label: 'Réservée', value: reservedMb }]}
            max={info.memoryMb}
            format={formatMb}
          />
          {warnings.map((warning) => (
            <Alert key={warning}>
              <TriangleAlert />
              <AlertDescription>{warning}</AlertDescription>
            </Alert>
          ))}
        </div>
      )}
    </Panel>
  )
}
