import { useQueryClient } from '@tanstack/react-query'
import { CircleCheck, Download, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import { confirm } from '@/components/common/confirm'
import { DialogButton } from '@/components/common/DialogButton'
import { Form, SubmitButton, TextInput } from '@/components/common/Form'
import { PasteButton } from '@/components/common/PasteButton'
import { Panel } from '@/components/common/Panel'
import { SecretValue } from '@/components/common/SecretValue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { runAction } from '@/lib/feedback'
import { formatAgo } from '@/lib/format'
import { UPDATE_PATH, type UpdateState, useUpdate } from '../useUpdate.ts'

const number = (tag: string) => tag.replace(/^v/, '')

export function UpdatesTab() {
  const state = useUpdate(true)
  const client = useQueryClient()
  const [checking, setChecking] = useState(false)
  if (!state) return <Spinner />
  const { progress, latest } = state
  const running = progress?.state === 'demandée' || progress?.state === 'en cours'
  const keep = (next: UpdateState) => client.setQueryData([UPDATE_PATH], next)
  const check = async () => {
    setChecking(true)
    await runAction(async () => keep(await api.post<UpdateState>(`${UPDATE_PATH}/check`)))
    setChecking(false)
  }
  const install = async () => {
    const accepted = await confirm({
      title: `Installer nkserv ${number(latest!)} ?`,
      description:
        'La base est sauvegardée, puis l’interface redémarre. Elle reste injoignable quelques instants. Les applications restent en ligne.',
      actionLabel: 'Installer',
    })
    if (accepted) await runAction(async () => keep(await api.post<UpdateState>(UPDATE_PATH, { version: latest })))
  }
  return (
    <div className="space-y-4">
      <Panel
        title={`nkserv ${state.current}`}
        description={[state.checkedAt && `Vérifié ${formatAgo(state.checkedAt)}`, state.source].filter(Boolean).join(' · ')}
        action={
          <div className="flex gap-2">
            <DialogButton label={state.hasToken ? 'Jeton' : 'Ajouter un jeton'} title="Accès au dépôt privé">
              {(close) => <TokenForm state={state} keep={keep} done={close} />}
            </DialogButton>
            <Button variant="outline" size="sm" onClick={check} disabled={checking}>
              {checking ? <Spinner /> : <RefreshCw />} Vérifier
            </Button>
          </div>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          {state.error ? (
            <p className="text-destructive">{state.error}</p>
          ) : latest ? (
            <>
              <p className="font-medium">Version {number(latest)} disponible</p>
              {state.canApply ? (
                <Button onClick={install} disabled={running}>
                  <Download /> Installer
                </Button>
              ) : (
                <SecretValue value="git pull && sudo ./deploy/install.sh" label="Commande de mise à jour" />
              )}
            </>
          ) : (
            <p className="flex items-center gap-2">
              {state.checkedAt ? (
                <>
                  <CircleCheck className="size-4 text-emerald-500" /> À jour
                </>
              ) : (
                <>
                  <Spinner /> Vérification en cours
                </>
              )}
            </p>
          )}
        </div>
      </Panel>
      {progress && (
        <Alert role="status" variant={progress.state === 'échouée' ? 'destructive' : 'default'}>
          {running && <Spinner />}
          <AlertTitle>
            Mise à jour {number(progress.version)} {progress.state}
          </AlertTitle>
          {progress.message && <AlertDescription>{progress.message}</AlertDescription>}
        </Alert>
      )}
    </div>
  )
}

type TokenProps = { state: UpdateState; keep: (next: UpdateState) => void; done: () => void }

function TokenForm({ state, keep, done }: TokenProps) {
  const [token, setToken] = useState('')
  const save = async (value: string) => {
    keep(await api.put<UpdateState>(`${UPDATE_PATH}/token`, { token: value }))
    done()
  }
  return (
    <Form onSubmit={() => save(token)}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
        <TextInput
          label="Jeton GitHub, lecture seule"
          type="password"
          autoComplete="off"
          value={token}
          onChange={(event) => setToken(event.target.value)}
          required
        />
        <PasteButton onPaste={setToken} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <a
          className="text-sm underline underline-offset-4"
          href="https://github.com/settings/personal-access-tokens/new?name=nkserv&contents=read"
          target="_blank"
          rel="noreferrer"
        >
          Créer le jeton sur GitHub
        </a>
        <div className="flex gap-2">
          {state.hasToken && (
            <Button type="button" variant="ghost" size="sm" onClick={() => void runAction(() => save(''))}>
              Retirer
            </Button>
          )}
          <SubmitButton>Enregistrer</SubmitButton>
        </div>
      </div>
    </Form>
  )
}
