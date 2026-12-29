import { useState } from 'react'
import { api } from '@/api/client'
import { Form, SubmitButton, TextInput } from '@/components/common/Form'
import { Panel } from '@/components/common/Panel'
import { PickInput } from '@/components/common/PickInput'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { notify, runAction } from '@/lib/feedback'

type Target = { endpoint: string; bucket: string; region: string }

const PROVIDERS = [
  { label: 'Amazon S3', endpoint: 'https://s3.eu-west-3.amazonaws.com', region: 'eu-west-3' },
  { label: 'Cloudflare R2', endpoint: 'https://IDENTIFIANT.r2.cloudflarestorage.com', region: 'auto' },
  { label: 'Scaleway', endpoint: 'https://s3.fr-par.scw.cloud', region: 'fr-par' },
  { label: 'Backblaze B2', endpoint: 'https://s3.eu-central-003.backblazeb2.com', region: 'eu-central-003' },
]

export function BackupTargetPanel() {
  const { data, reload } = useResource<Target | null>('/backup-target')
  const [preset, setPreset] = useState<(typeof PROVIDERS)[number]>()
  if (data === undefined) return null
  const initial = preset ?? data ?? undefined
  return (
    <Panel
      title="Copie externe des sauvegardes"
      description={data ? `Vers « ${data.bucket} » sur ${new URL(data.endpoint).host}.` : 'Un stockage compatible S3 à vous.'}
      action={
        data && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              void runAction(async () => {
                await api.put('/backup-target', {})
                await reload()
              }, 'Copie externe arrêtée')
            }
          >
            Retirer
          </Button>
        )
      }
    >
      <div className="grid gap-4">
        <PickInput
          label="Fournisseur"
          value={preset?.label ?? ''}
          options={PROVIDERS.map((provider) => ({ value: provider.label, label: provider.label }))}
          onValueChange={(label) => setPreset(PROVIDERS.find((provider) => provider.label === label))}
        />
        <Form
          key={initial?.endpoint ?? 'vide'}
          resetOnSuccess
          onSubmit={async (values) => {
            await api.put('/backup-target', values)
            notify('Stockage enregistré')
            setPreset(undefined)
            await reload()
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput label="Adresse" name="endpoint" type="url" required defaultValue={initial?.endpoint} />
            <TextInput label="Région" name="region" defaultValue={initial?.region ?? 'auto'} />
            <TextInput label="Compartiment" name="bucket" required defaultValue={data?.bucket} />
            <TextInput label="Clé d’accès" name="accessKey" required autoComplete="off" />
            <TextInput label="Clé secrète" name="secretKey" type="password" required autoComplete="new-password" />
          </div>
          <SubmitButton className="justify-self-end">Enregistrer</SubmitButton>
        </Form>
      </div>
    </Panel>
  )
}
