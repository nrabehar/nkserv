import { Server as ServerIcon, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { confirm } from '@/components/common/confirm'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { href } from '@/hooks/useRoute'
import { notify, runAction } from '@/lib/feedback'
import { api } from '@/api/client'
import type { Server } from '@/api/types'
import { Stat } from '@/components/common/Stat'
import { DialogButton } from '@/components/common/DialogButton'
import { Form, SlugInput, SubmitButton } from '@/components/common/Form'
import { Panel } from '@/components/common/Panel'
import { byText, ListView } from '@/components/common/ListView'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { SecretValue } from '@/components/common/SecretValue'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { formatBytes, formatMb, formatNumber } from '@/lib/format'
import { uniqueName } from '@/lib/suggest'

export function ServersTab({ servers, reload }: { servers: Server[]; reload: () => Promise<void> }) {
  const [install, setInstall] = useState<Installation | null>(null)
  const [renewed, setRenewed] = useState(false)
  // Une autre machine ne peut joindre la plateforme qu'en https : sinon, ne rien créer d'inutilisable.
  const reachable = window.location.protocol === 'https:'
  return (
    <>
      <ListView
        bare
        items={servers}
        itemKey={(server) => server.id}
        search={(server) => server.name}
        empty={{ icon: ServerIcon, title: 'Aucun serveur' }}
        filters={[
          {
            label: 'État',
            options: [
              { value: 'online', label: 'Connectés' },
              { value: 'offline', label: 'Injoignables' },
            ],
            match: (server, value) => server.online === (value === 'online'),
          },
        ]}
        sorts={[
          { label: 'Par nom', compare: byText((server) => server.name) },
          { label: 'Mémoire réservée', compare: (a, b) => b.reservedMb - a.reservedMb },
        ]}
        actions={
          <DialogButton variant="default" size="default" label="Ajouter un serveur" title="Ajouter un serveur">
            {reachable ? (
              <Form
                resetOnSuccess
                onSubmit={async (values) => {
                  setRenewed(false)
                  setInstall(await api.post<Installation>('/admin/servers', values))
                  await reload()
                }}
              >
                <SlugInput
                  key={servers.length}
                  defaultValue={uniqueName(
                    'serveur',
                    servers.map((server) => server.name),
                  )}
                  hint="Nom proposé, modifiable."
                />
                <SubmitButton className="justify-self-end">Ajouter</SubmitButton>
              </Form>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-muted-foreground text-sm">Mettez d'abord nkserv sur votre domaine.</p>
                <Button variant="outline" size="sm" render={<a href={href('admin', 'domaine')} />} nativeButton={false}>
                  Mettre mon domaine
                </Button>
              </div>
            )}
            {install && <Steps install={install} />}
          </DialogButton>
        }
      >
        {(shown) => (
          <div className="grid gap-4 2xl:grid-cols-2">
            {shown.map((server) => (
              <ServerPanel
                key={server.id}
                server={server}
                reload={reload}
                onInstall={(next) => {
                  setRenewed(true)
                  setInstall(next)
                }}
              />
            ))}
          </div>
        )}
      </ListView>
      {/* La commande renouvelée depuis une carte s'ouvre par-dessus la liste. */}
      <Dialog open={!!install && renewed} onOpenChange={(open) => !open && setRenewed(false)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Installation</DialogTitle>
          </DialogHeader>
          {install && <Steps install={install} />}
        </DialogContent>
      </Dialog>
    </>
  )
}

type ServerPanelProps = { server: Server; reload: () => Promise<void>; onInstall: (install: Installation) => void }

function ServerPanel({
  server: { id, name, online, info, reservedMb, warnings, testMachine },
  reload,
  onInstall,
}: ServerPanelProps) {
  const renew = async () => {
    await runAction(async () => onInstall(await api.post<Installation>(`/admin/servers/${id}/token`)))
  }
  const remove = async () => {
    const accepted = await confirm({
      title: `Retirer le serveur ${name} ?`,
      description: 'Son agent ne pourra plus se connecter. La machine elle-même n’est pas modifiée.',
      actionLabel: 'Retirer',
      destructive: true,
    })
    if (accepted && (await runAction(() => api.delete(`/admin/servers/${id}`), 'Serveur retiré'))) await reload()
  }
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
      {!online && name !== 'local' && (
        <div className="mb-4 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={renew}>
            Afficher la commande d'installation
          </Button>
          <Button variant="ghost" size="sm" onClick={remove}>
            Retirer
          </Button>
        </div>
      )}
      {info.docker && (
        <div className="grid gap-4">
          <Stat
            label="Mémoire réservée par les applications"
            value={formatMb(reservedMb)}
            note={`sur ${formatMb(info.memoryMb)}`}
          />
          {warnings.length > 0 && (
            <ul className="divide-y rounded-lg border">
              {warnings.map((warning) => (
                <li key={warning.title} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                  <TriangleAlert className="text-warning size-4" />
                  <span>{warning.title}</span>
                  {testMachine && <span className="text-muted-foreground text-xs">normal sur un poste de test</span>}
                  <div className="ml-auto">
                    <DialogButton label="Corriger" title={warning.title} wide>
                      <div className="grid gap-4 text-sm">
                        <p>{warning.risk}</p>
                        {warning.steps.map((step) => (
                          <div key={step.command} className="grid gap-1">
                            <span className="text-muted-foreground text-xs">{step.label}</span>
                            <SecretValue value={step.command} label="Commande" />
                          </div>
                        ))}
                      </div>
                    </DialogButton>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {online && <Maintenance id={id} />}
        </div>
      )}
    </Panel>
  )
}

type Disk = { images: number; unusedImages: number; containers: number; volumes: number }

function Maintenance({ id }: { id: string }) {
  const { data, reload } = useResource<Disk>(`/admin/servers/${id}/disk`, 120_000)
  const clean = () =>
    runAction(async () => {
      const { reclaimed } = await api.post<{ reclaimed: number }>(`/admin/servers/${id}/cleanup`)
      notify(`${formatBytes(reclaimed)} libérés`)
      await reload()
    })
  const restart = async () => {
    const accepted = await confirm({
      title: 'Redémarrer le proxy ?',
      description: 'Tous les sites de ce serveur sont injoignables quelques secondes.',
      actionLabel: 'Redémarrer',
      destructive: true,
    })
    if (accepted) await runAction(() => api.post(`/admin/servers/${id}/restart-proxy`), 'Proxy redémarré')
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
      <p className="text-muted-foreground text-xs">
        {data
          ? `Images ${formatBytes(data.images)}, volumes ${formatBytes(data.volumes)}, conteneurs ${formatBytes(data.containers)}`
          : 'Calcul de la place occupée…'}
      </p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={clean}>
          Retirer les images inutilisées
        </Button>
        <Button variant="outline" size="sm" onClick={restart}>
          Redémarrer le proxy
        </Button>
      </div>
    </div>
  )
}

type Installation = { token: string; command: string | null; platformUrl: string; dns: string }

function Steps({ install }: { install: Installation }) {
  return (
    <Alert>
      <AlertTitle>
        {install.command ? 'Il reste deux choses à faire' : 'Cette plateforme n’est pas joignable de l’extérieur'}
      </AlertTitle>
      <AlertDescription>
        {install.command ? (
          <ol className="grid gap-3">
            <li>
              1. Sur la nouvelle machine, lancez cette commande. Elle contient le jeton, qui ne sera plus affiché.
              <SecretValue value={install.command} label="Commande d’installation" />
            </li>
            <li>
              2. Chez votre fournisseur DNS, faites pointer ce nom vers l’adresse IP de la machine.
              <SecretValue value={install.dns} label="Nom DNS" />
            </li>
          </ol>
        ) : (
          <p>
            Son adresse est {install.platformUrl}, qui ne vaut que sur cet ordinateur. Une autre machine ne peut pas s’y
            connecter. Installez d’abord la plateforme sur un serveur avec une adresse https, puis ajoutez le serveur depuis là.
          </p>
        )}
      </AlertDescription>
    </Alert>
  )
}
