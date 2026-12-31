import { FileCog, Pencil, Plus, Trash2 } from 'lucide-react'
import { api } from '@/api/client'
import { confirm } from '@/components/common/confirm'
import { DialogButton } from '@/components/common/DialogButton'
import { Form, SelectInput, SubmitButton, TextArea, TextInput } from '@/components/common/Form'
import { byText, ListView } from '@/components/common/ListView'
import { Loading } from '@/components/common/Loading'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { notify, runAction } from '@/lib/feedback'
import type { TabProps } from '../ServicePage.tsx'

type ConfigFile = { path: string; content: string; unit?: string }

const same = (a: ConfigFile, b: ConfigFile) => a.path === b.path && a.unit === b.unit

/** Fichiers de configuration posés dans le conteneur, sans reconstruire l'image. */
export function FilesTab({ service }: TabProps) {
  const { data, error, reload } = useResource<{ files: ConfigFile[] }>(`/services/${service.id}/files`)
  if (!data) return <Loading error={error} onRetry={reload} />
  const { files } = data

  const store = async (next: ConfigFile[], message: string) => {
    await api.put(`/services/${service.id}/files`, { files: next })
    notify(message)
    await reload()
  }
  const remove = async (file: ConfigFile) => {
    const accepted = await confirm({
      title: 'Retirer ce fichier ?',
      description: `${file.path} ne sera plus écrit dans le conteneur au prochain déploiement.`,
      actionLabel: 'Retirer',
      destructive: true,
    })
    if (accepted)
      await runAction(() =>
        store(
          files.filter((other) => !same(other, file)),
          'Retiré. Déployez pour appliquer.',
        ),
      )
  }
  const form = (close: () => void, current?: ConfigFile) => (
    <Form
      onSubmit={async (values) => {
        const file = { path: values.path!, content: values.content ?? '', ...(values.unit ? { unit: values.unit } : {}) }
        await store([...files.filter((other) => !current || !same(other, current)), file], 'Enregistré. Déployez pour appliquer.')
        close()
      }}
    >
      {service.targets.length > 0 && (
        <SelectInput
          label="Conteneur"
          name="unit"
          options={service.targets.map(({ name }) => ({ value: name, label: name }))}
          defaultValue={current?.unit}
        />
      )}
      <TextInput
        label="Chemin dans le conteneur"
        name="path"
        required
        maxLength={100}
        className="[&_input]:font-mono"
        placeholder="/etc/nginx/conf.d/default.conf"
        defaultValue={current?.path}
      />
      <TextArea label="Contenu" name="content" className="max-h-96" defaultValue={current?.content} />
      <SubmitButton className="justify-self-end">Enregistrer</SubmitButton>
    </Form>
  )

  return (
    <ListView
      compact
      items={files}
      itemKey={(file) => `${file.unit ?? ''}:${file.path}`}
      search={(file) => `${file.path} ${file.unit ?? ''}`}
      sorts={[{ label: 'Par chemin', compare: byText((file) => file.path) }]}
      empty={{
        icon: FileCog,
        title: 'Aucun fichier',
        description:
          'Un fichier de configuration est écrit dans le conteneur à chaque déploiement, à la place de celui de l’image.',
      }}
      actions={
        <DialogButton
          variant="default"
          size="default"
          title="Ajouter un fichier"
          label={
            <>
              <Plus /> Ajouter un fichier
            </>
          }
        >
          {(close) => form(close)}
        </DialogButton>
      }
    >
      {(shown) => (
        <ul className="divide-y">
          {shown.map((file) => (
            <li key={`${file.unit ?? ''}:${file.path}`} className="flex flex-wrap items-center gap-3 p-4 text-sm">
              <code className="font-mono break-all">{file.path}</code>
              {file.unit && <span className="text-muted-foreground text-xs">{file.unit}</span>}
              <div className="ml-auto flex gap-1">
                <DialogButton
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Modifier ${file.path}`}
                  title="Modifier le fichier"
                  label={<Pencil />}
                >
                  {(close) => form(close, file)}
                </DialogButton>
                <Button variant="ghost" size="icon-sm" aria-label={`Retirer ${file.path}`} onClick={() => void remove(file)}>
                  <Trash2 />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </ListView>
  )
}
