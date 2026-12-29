import { Trash2, Users } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import { Form, SelectInput, SubmitButton, TextInput } from '@/components/common/Form'
import { byText, ListView } from '@/components/common/ListView'
import { Panel } from '@/components/common/Panel'
import { PasteButton } from '@/components/common/PasteButton'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { notify, runAction } from '@/lib/feedback'

type Member = { id: string; email: string; role: 'viewer' | 'developer' }

const ROLES = [
  { value: 'developer', label: 'Développeur (déploie et configure)' },
  { value: 'viewer', label: 'Lecteur (sans les secrets)' },
]
const ROLE_NAMES = { developer: 'Développeur', viewer: 'Lecteur' }

export function MembersPanel({ projectId }: { projectId: string }) {
  const { data: members, reload } = useResource<Member[]>(`/projects/${projectId}/members`)
  const [email, setEmail] = useState('')
  const remove = async (member: Member) => {
    if (await runAction(() => api.delete(`/projects/${projectId}/members/${member.id}`), 'Membre retiré')) await reload()
  }
  return (
    <Panel title="Membres" description="Les ressources du projet restent comptées sur votre offre.">
      <div className="grid min-w-0 grid-cols-1 gap-4">
        <ListView
          compact
          items={members ?? []}
          itemKey={(member) => member.id}
          search={(member) => member.email}
          empty={{ icon: Users, title: 'Vous êtes seul sur ce projet' }}
          filters={[
            {
              label: 'Rôle',
              options: Object.entries(ROLE_NAMES).map(([value, label]) => ({ value, label })),
              match: (member, value) => member.role === value,
            },
          ]}
          sorts={[{ label: 'Par adresse', compare: byText((member) => member.email) }]}
        >
          {(shown) => (
            <ul className="divide-y">
              {shown.map((member) => (
                <li key={member.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0 truncate">{member.email}</span>
                  <span className="text-muted-foreground ml-auto text-xs">{ROLE_NAMES[member.role]}</span>
                  <Button variant="ghost" size="icon-sm" aria-label={`Retirer ${member.email}`} onClick={() => remove(member)}>
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </ListView>
        <Form
          onSubmit={async (values) => {
            await api.post(`/projects/${projectId}/members`, values)
            setEmail('')
            await reload()
            notify('Membre ajouté')
          }}
        >
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            <TextInput
              label="Adresse du compte"
              name="email"
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <PasteButton onPaste={(text) => setEmail(text.trim())} />
          </div>
          <SelectInput label="Rôle" name="role" options={ROLES} defaultValue="developer" />
          <SubmitButton className="justify-self-end">Ajouter</SubmitButton>
        </Form>
      </div>
    </Panel>
  )
}
