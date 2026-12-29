import { Package, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import { Form, SubmitButton, TextInput } from '@/components/common/Form'
import { byText, ListView } from '@/components/common/ListView'
import { Panel } from '@/components/common/Panel'
import { PasteButton } from '@/components/common/PasteButton'
import { PickInput } from '@/components/common/PickInput'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { notify, runAction } from '@/lib/feedback'

type Registry = { id: string; server: string; username: string }

const SERVERS = ['ghcr.io', 'docker.io', 'registry.gitlab.com'].map((value) => ({ value, label: value }))

export function RegistriesPanel() {
  const { data, reload } = useResource<Registry[]>('/registries')
  const [password, setPassword] = useState('')
  return (
    <Panel title="Registres d'images privés">
      <div className="grid gap-4">
        {!!data?.length && (
          <ListView
            compact
            items={data}
            itemKey={(registry) => registry.id}
            search={(registry) => `${registry.server} ${registry.username}`}
            empty={{ icon: Package, title: 'Aucun registre' }}
            sorts={[{ label: 'Par registre', compare: byText((registry) => registry.server) }]}
          >
            {(shown) => (
              <ul className="divide-y">
                {shown.map((registry) => (
                  <li key={registry.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <span className="font-medium">{registry.server}</span>
                    <span className="text-muted-foreground min-w-0 truncate text-xs">{registry.username}</span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="ml-auto"
                      aria-label={`Retirer ${registry.server}`}
                      onClick={async () => {
                        if (await runAction(() => api.delete(`/registries/${registry.id}`), 'Registre retiré')) await reload()
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </ListView>
        )}
        <Form
          resetOnSuccess
          onSubmit={async (values) => {
            await api.post('/registries', values)
            setPassword('')
            notify('Registre ajouté')
            await reload()
          }}
        >
          <PickInput label="Registre" name="server" options={SERVERS} custom={{ placeholder: 'registry.exemple.org' }} />
          <TextInput label="Identifiant" name="username" required />
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            <TextInput
              label="Jeton d'accès"
              name="password"
              type="password"
              autoComplete="off"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <PasteButton onPaste={setPassword} />
          </div>
          <SubmitButton className="justify-self-end">Ajouter</SubmitButton>
        </Form>
      </div>
    </Panel>
  )
}
