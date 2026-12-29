import { BookMarked, Lock, Plug } from 'lucide-react'
import { useState } from 'react'
import { Combo } from '@/components/common/Combo'
import { byText, ListView } from '@/components/common/ListView'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { useResource } from '@/hooks/useResource'
import { href } from '@/hooks/useRoute'

type Connection = { id: string; provider: string; login: string }
type Repository = { name: string; url: string; private: boolean }
type Pick = (url: string, connectionId: string) => void

/** Les dépôts des comptes connectés : un clic remplit l'adresse, le jeton reste sur le serveur. */
export function ForgeRepositories({ url, onPick }: { url: string; onPick: Pick }) {
  const { data: connections } = useResource<Connection[]>('/git/connections')
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<string>()
  if (!connections) return null
  const active = connections.find((entry) => entry.id === selected) ?? connections[0]
  if (!active)
    return (
      <Button variant="outline" size="sm" nativeButton={false} render={<a href={href('integrations', 'depots')} />}>
        <Plug /> Connecter GitHub
      </Button>
    )
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button type="button" variant="outline" size="sm" />}>
        <BookMarked /> Mes dépôts
      </DialogTrigger>
      <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Choisir un dépôt</DialogTitle>
        </DialogHeader>
        {connections.length > 1 && (
          <Combo
            aria-label="Compte"
            value={active.id}
            onChange={setSelected}
            options={connections.map((entry) => ({ value: entry.id, label: entry.login }))}
          />
        )}
        <Repositories
          key={active.id}
          connectionId={active.id}
          url={url}
          onPick={(repository, connection) => {
            onPick(repository, connection)
            setOpen(false)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

function Repositories({ connectionId, url, onPick }: { connectionId: string; url: string; onPick: Pick }) {
  const { data, error } = useResource<Repository[]>(`/git/connections/${connectionId}/repositories`)
  if (error) return <p className="text-destructive text-sm">{error}</p>
  if (!data) return <p className="text-muted-foreground text-sm">Lecture des dépôts…</p>
  return (
    <ListView
      compact
      items={data}
      itemKey={(repository) => repository.url}
      search={(repository) => repository.name}
      empty={{ icon: BookMarked, title: 'Aucun dépôt' }}
      filters={[
        {
          label: 'Visibilité',
          options: [
            { value: 'prive', label: 'Privés' },
            { value: 'public', label: 'Publics' },
          ],
          match: (repository, value) => repository.private === (value === 'prive'),
        },
      ]}
      sorts={[
        { label: 'Ordre de la forge', compare: () => 0 },
        { label: 'Par nom', compare: byText((repository) => repository.name) },
      ]}
    >
      {(shown) => (
        <ul className="divide-y">
          {shown.map((repository) => (
            <li key={repository.url}>
              <button
                type="button"
                aria-pressed={url === repository.url}
                onClick={() => onPick(repository.url, connectionId)}
                className="hover:bg-muted aria-pressed:bg-muted flex w-full items-center gap-2 px-3 py-2 text-left text-sm"
              >
                <span className="min-w-0 flex-1 truncate">{repository.name}</span>
                {repository.private && <Lock className="text-muted-foreground size-3.5" aria-label="Privé" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </ListView>
  )
}
