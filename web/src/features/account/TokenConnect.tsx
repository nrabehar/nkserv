import { useState } from 'react'
import { api } from '@/api/client'
import { Form, SubmitButton, TextInput } from '@/components/common/Form'
import { PasteButton } from '@/components/common/PasteButton'
import { notify } from '@/lib/feedback'

const TOKEN_PAGES = {
  github: {
    url: 'https://github.com/settings/tokens/new?scopes=repo,admin:repo_hook&description=nkserv',
    scopes: 'repo et admin:repo_hook',
  },
  gitlab: { url: 'https://gitlab.com/-/user_settings/personal_access_tokens?name=nkserv&scopes=api', scopes: 'api' },
}

type Props = { provider: 'github' | 'gitlab'; onConnected: () => Promise<unknown> }

/** Le jeton se crée sur la forge, déjà rempli, puis se colle ici une seule fois. */
export function TokenConnect({ provider, onConnected }: Props) {
  const [token, setToken] = useState('')
  const page = TOKEN_PAGES[provider]
  return (
    <Form
      onSubmit={async (values) => {
        await api.post('/git/connections', { ...values, provider })
        notify('Compte connecté')
        setToken('')
        await onConnected()
      }}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
        <TextInput
          label="Jeton d’accès personnel"
          name="token"
          type="password"
          autoComplete="off"
          required
          value={token}
          onChange={(event) => setToken(event.target.value)}
        />
        <PasteButton onPaste={setToken} />
      </div>
      <p className="text-muted-foreground text-xs">
        <a className="underline" href={page.url} target="_blank" rel="noreferrer">
          Créer le jeton
        </a>{' '}
        avec les droits {page.scopes}. Une seule fois : vos dépôts se choisissent ensuite dans une liste.
      </p>
      <details>
        <summary className="cursor-pointer text-xs">Serveur auto-hébergé</summary>
        <TextInput className="mt-2" label="Adresse" name="baseUrl" type="url" placeholder="https://git.exemple.org" />
      </details>
      <SubmitButton className="justify-self-end">Connecter</SubmitButton>
    </Form>
  )
}
