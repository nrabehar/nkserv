import { ArrowRightLeft, CircleAlert, CircleCheck, CircleDashed, Download, Square, Undo2, Wrench } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import { confirm } from '@/components/common/confirm'
import { DialogButton } from '@/components/common/DialogButton'
import { EmptyState } from '@/components/common/EmptyState'
import { Form, SelectInput, SubmitButton, SwitchInput, TextInput } from '@/components/common/Form'
import { Loading } from '@/components/common/Loading'
import { Panel } from '@/components/common/Panel'
import { SecretValue } from '@/components/common/SecretValue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { href } from '@/hooks/useRoute'
import { useResource } from '@/hooks/useResource'
import { runAction } from '@/lib/feedback'

const PATH = '/admin/dokploy'
type Item = {
  id: string
  name: string
  kind: string
  project: string
  status: 'attente' | 'en cours' | 'repris' | 'échec' | 'non repris'
  serviceId?: string
  running: boolean
  notes: string[]
  error?: string
}
type State = {
  present: boolean
  readable: boolean
  stopped: boolean
  phase: 'neuf' | 'préparé' | 'basculé' | 'supprimé'
  job: { name: string; step: string; error?: string; running: boolean; stopping?: number } | null
  items: Item[]
  invitations: { email: string; link: string }[]
  archive?: string
  left: string[]
  journal: { at: string; line: string }[]
}
type Content = {
  accounts: {
    id: string
    email: string
    password: boolean
    exists: boolean
    banned: boolean
    twoFactor: boolean
    manager: boolean
  }[]
  projects: {
    id: string
    title: string
    owner: string
    members: string[]
    services: { id: string; name: string; kind: string; running: boolean; blocked?: string; notes: string[] }[]
  }[]
  github: string[]
}

export function DokployTab() {
  const { data: state, error, reload } = useResource<State>(PATH, 2500)
  if (!state) return <Loading error={error} onRetry={reload} />
  if (!state.present && state.phase === 'neuf') return <EmptyState icon={Download} title="Aucun Dokploy sur ce serveur" />
  const running = !!state.job?.running
  const send = (path: string, body: object = {}) =>
    runAction(async () => {
      await api.post(`${PATH}/${path}`, body)
      await reload()
    })
  return (
    <div className="space-y-4">
      {state.job && (running || state.job.error) && (
        <Alert role="status" variant={state.job.error ? 'destructive' : 'default'}>
          {running ? <Spinner /> : <CircleAlert />}
          <AlertTitle>{state.job.name}</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            {state.job.error ?? state.job.step}
            {running && state.job.name === 'Reprise' && (
              <Button variant="outline" size="sm" disabled={!!state.job.stopping} onClick={() => void send('arret')}>
                <Square /> {state.job.stopping ? 'Arrêt en cours' : 'Arrêter'}
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}
      {!running && <NextStep state={state} send={send} />}
      {state.phase === 'neuf' && !running && state.readable && !state.items.length && <Content send={send} />}
      {state.invitations.length > 0 && (
        <Panel title="Comptes sans mot de passe" description="À transmettre à chacun. Valable sept jours.">
          <div className="grid gap-3">
            {state.invitations.map(({ email, link }) => (
              <div key={email} className="grid gap-1">
                <p className="text-sm font-medium">{email}</p>
                <SecretValue label={email} value={link} />
              </div>
            ))}
          </div>
        </Panel>
      )}
      {state.items.length > 0 && <Items items={state.items} />}
      {state.journal.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer">Journal</summary>
          <ol className="text-muted-foreground mt-2 grid gap-1 font-mono text-xs">
            {state.journal.map((entry, index) => (
              <li key={index}>
                {new Date(entry.at).toLocaleTimeString('fr-FR')} {entry.line}
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  )
}

type Send = (path: string, body?: object) => Promise<boolean>

/** Une seule action mise en avant à chaque étape. */
function NextStep({ state, send }: { state: State; send: Send }) {
  if (state.phase === 'supprimé')
    return (
      <Alert>
        <CircleCheck />
        <AlertTitle>Dokploy est supprimé</AlertTitle>
        <AlertDescription>
          {state.archive && <p>Ses réglages sont archivés sur le serveur : {state.archive}.dump</p>}
          {state.left.length > 0 && <p>Resté dans Docker : {state.left.join(' ; ')}</p>}
        </AlertDescription>
      </Alert>
    )
  const behind = state.items.filter((item) => item.status !== 'repris' || item.error)
  const broken = state.items.filter((item) => item.status === 'repris' && item.error)
  const back = async () => {
    const accepted = await confirm({
      title: 'Revenir à Dokploy ?',
      description:
        state.phase === 'basculé'
          ? 'Dokploy reprend les sites avec ses données du moment de la bascule. Ce qui a été écrit depuis reste dans nkserv.'
          : 'Les services de Dokploy redémarrent.',
      actionLabel: 'Revenir à Dokploy',
      destructive: true,
    })
    if (accepted) await send('retour')
  }
  if (state.phase === 'basculé')
    return (
      <Panel
        title={broken.length ? `${broken.length} service(s) en panne` : 'nkserv sert vos sites'}
        description={
          broken.length
            ? `${broken.map((item) => item.name).join(', ')} : nkserv les reconstruit et les relance, quel que soit leur propriétaire.`
            : 'Dokploy est arrêté, intact. Vérifiez vos sites avant de le supprimer.'
        }
        footer={
          <>
            <Button variant="outline" onClick={back}>
              <Undo2 /> Revenir à Dokploy
            </Button>
            {broken.length > 0 && (
              <Button onClick={() => void send('reparation')}>
                <Wrench /> Réparer
              </Button>
            )}
            <DialogButton label="Supprimer Dokploy" title="Supprimer Dokploy" variant="destructive" size="default">
              {(close) => <RemoveForm behind={behind} send={send} done={close} />}
            </DialogButton>
          </>
        }
      />
    )
  if (state.stopped)
    return (
      <Panel
        title="Bascule interrompue"
        description="Des services de Dokploy sont arrêtés."
        footer={
          <Button onClick={back}>
            <Undo2 /> Revenir à Dokploy
          </Button>
        }
      />
    )
  if (!state.readable)
    return (
      <Alert variant="destructive">
        <CircleAlert />
        <AlertTitle>La base de Dokploy ne tourne pas</AlertTitle>
        <AlertDescription>Démarrez Dokploy pour que nkserv puisse la lire.</AlertDescription>
      </Alert>
    )
  if (!state.items.length) return null
  const lost = behind.filter((item) => item.running)
  const switchOver = async () => {
    const accepted = await confirm({
      title: 'Basculer vers nkserv ?',
      description:
        'Les sites s’arrêtent le temps de copier les dernières données, puis nkserv prend les ports 80 et 443. En cas d’échec de la copie, Dokploy redémarre seul.',
      actionLabel: 'Basculer',
      acknowledge: lost.length ? `Laisser arrêtés : ${lost.map((item) => item.name).join(', ')}` : undefined,
    })
    if (accepted) await send('bascule', { force: lost.length > 0 })
  }
  return (
    <Panel
      title={behind.length ? `${behind.length} service(s) à revoir` : 'Tout est prêt'}
      description="Dokploy sert toujours vos sites. Rien n’a changé pour vos visiteurs."
      footer={
        <>
          <Button variant="outline" onClick={() => void send('reprise')}>
            <Download /> {behind.length ? 'Réessayer' : 'Reprendre les nouveautés'}
          </Button>
          {state.phase === 'préparé' && (
            <Button onClick={switchOver}>
              <ArrowRightLeft /> Basculer vers nkserv
            </Button>
          )}
        </>
      }
    />
  )
}

function RemoveForm({ behind, send, done }: { behind: Item[]; send: Send; done: () => void }) {
  const [erase, setErase] = useState(false)
  const [word, setWord] = useState('')
  const remove = async () => {
    if (await send('suppression', { confirm: word, erase, force: behind.length > 0 })) done()
  }
  return (
    <Form onSubmit={remove}>
      <p className="text-sm">
        Dokploy et ses conteneurs sont retirés. Ses réglages sont archivés sur le serveur. Il ne sera plus possible d’y revenir.
      </p>
      {behind.length > 0 && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertTitle>Pas repris, ou en panne</AlertTitle>
          <AlertDescription>{behind.map((item) => item.name).join(', ')}. Leurs données restent dans Docker.</AlertDescription>
        </Alert>
      )}
      <SwitchInput
        label="Effacer aussi les anciennes données"
        hint="Seulement les volumes dont la copie a été vérifiée."
        checked={erase}
        onCheckedChange={setErase}
      />
      <TextInput
        label="Tapez « dokploy » pour confirmer"
        autoComplete="off"
        value={word}
        onChange={(event) => setWord(event.target.value)}
        required
      />
      <SubmitButton>Supprimer Dokploy</SubmitButton>
    </Form>
  )
}

/** Ce que Dokploy contient. Tout est déjà réglé : il suffit de lancer. */
function Content({ send }: { send: Send }) {
  const { data, error, reload } = useResource<Content>(`${PATH}/contenu`)
  const [owners, setOwners] = useState<Record<string, string>>({})
  const [admins, setAdmins] = useState<string[]>([])
  if (!data) return <Loading error={error} onRetry={reload} />
  const services = data.projects.flatMap((project) => project.services)
  const people = data.accounts.map((account) => ({ value: account.id, label: account.email }))
  return (
    <>
      <Panel
        title="Tout reprendre de Dokploy"
        description={[
          `${data.accounts.length} compte(s)`,
          `${data.projects.length} projet(s)`,
          `${services.length} service(s)`,
          data.github.length && `GitHub : ${data.github.join(', ')}`,
        ]
          .filter(Boolean)
          .join(' · ')}
        footer={
          <>
            <p className="text-muted-foreground text-sm">Dokploy continue de tourner.</p>
            <Button onClick={() => void send('reprise', { owners, admins })}>
              <Download /> Tout reprendre
            </Button>
          </>
        }
      />
      <Panel title="Projets" description="Le propriétaire compte ces services dans son offre. Les autres gardent leur accès.">
        <ul className="divide-y">
          {data.projects.map((project) => (
            <li key={project.id} className="grid gap-3 py-3 first:pt-0 last:pb-0 sm:grid-cols-[1fr_16rem] sm:items-center">
              <div className="min-w-0">
                <p className="font-medium">{project.title}</p>
                <p className="text-muted-foreground text-sm">{project.services.map((service) => service.name).join(', ')}</p>
                {project.services
                  .filter((service) => service.blocked)
                  .map((service) => (
                    <p key={service.id} className="text-destructive text-sm">
                      {service.name} : {service.blocked}
                    </p>
                  ))}
              </div>
              <SelectInput
                label="Propriétaire"
                options={people}
                value={owners[project.id] ?? project.owner}
                onValueChange={(owner) => setOwners({ ...owners, [project.id]: owner })}
              />
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Comptes" description="Chacun garde son mot de passe Dokploy.">
        <div className="grid gap-2">
          {data.accounts.map((account) => (
            <SwitchInput
              key={account.id}
              label={account.email}
              hint={[
                account.exists ? 'existe déjà ici, laissé tel quel' : 'administrateur de nkserv',
                !account.password && 'recevra un lien pour choisir un mot de passe',
                account.twoFactor && 'double authentification à réactiver',
                account.banned && 'suspendu dans Dokploy',
              ]
                .filter(Boolean)
                .join(' · ')}
              disabled={account.exists}
              checked={admins.includes(account.id)}
              onCheckedChange={(on) => setAdmins(on ? [...admins, account.id] : admins.filter((id) => id !== account.id))}
            />
          ))}
        </div>
      </Panel>
    </>
  )
}

function Items({ items }: { items: Item[] }) {
  const projects = [...new Set(items.map((item) => item.project))]
  return projects.map((project) => (
    <Panel key={project} title={project}>
      <ul className="divide-y">
        {items
          .filter((item) => item.project === project)
          .map((item) => (
            <li key={item.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
              <Mark item={item} />
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium">
                  {item.serviceId ? <a href={href('service', item.serviceId)}>{item.name}</a> : item.name}
                </p>
                {item.error && <p className="text-destructive">{item.error}</p>}
                {item.notes.map((note) => (
                  <p key={note} className="text-muted-foreground">
                    {note}
                  </p>
                ))}
              </div>
              <Badge variant="outline">{item.status}</Badge>
            </li>
          ))}
      </ul>
    </Panel>
  ))
}

function Mark({ item }: { item: Item }) {
  if (item.status === 'en cours') return <Spinner className="mt-0.5" />
  if (item.error) return <CircleAlert className="text-destructive mt-0.5 size-4" />
  if (item.status === 'repris') return <CircleCheck className="mt-0.5 size-4 text-emerald-500" />
  return <CircleDashed className="text-muted-foreground mt-0.5 size-4" />
}
