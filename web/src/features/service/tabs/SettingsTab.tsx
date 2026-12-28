import { api } from '@/api/client'
import type { ServiceDetail } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { Form, type FormValues, SelectInput, SubmitButton, SwitchInput, TextArea, TextInput } from '@/components/common/Form'
import { Panel } from '@/components/common/Panel'
import { SecretValue } from '@/components/common/SecretValue'
import { Button } from '@/components/ui/button'
import { navigate } from '@/hooks/useRoute'
import { runAction } from '@/lib/feedback'
import { BUILD_MODES } from '../build-modes.ts'
import type { TabProps } from '../ServicePage.tsx'

const NUMBERS = ['cpu', 'memoryMb', 'port']

/** Ne garde que les champs remplis : un champ vide laisse la valeur actuelle. */
const toChanges = (values: FormValues) =>
  Object.fromEntries(
    Object.entries(values)
      .filter(([, value]) => value !== '')
      .map(([name, value]) => [name, NUMBERS.includes(name) ? Number(value) : value]),
  )

export function SettingsTab({ service, save }: TabProps) {
  const { kind, config } = service
  return (
    <div className="space-y-4">
      {kind === 'git' && (
        <SettingsForm title="Source" description="Le dépôt à construire." onSubmit={(values) => save(toChanges(values))}>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput className="sm:col-span-2" label="Dépôt" name="url" defaultValue={config.url} required />
            <TextInput label="Branche" name="branch" defaultValue={config.branch} required />
            <TextInput label="Dossier" name="root" defaultValue={config.root} />
            <SelectInput label="Construction" name="mode" options={BUILD_MODES} defaultValue={config.mode} />
            <TextInput label="Dockerfile" name="dockerfile" defaultValue={config.dockerfile} />
            <TextInput
              className="sm:col-span-2"
              label="Jeton d'accès"
              name="gitToken"
              type="password"
              autoComplete="off"
              hint={
                service.hasGitToken ? 'Un jeton est enregistré. Laissez vide pour le garder.' : 'Seulement pour un dépôt privé.'
              }
            />
          </div>
        </SettingsForm>
      )}
      {kind === 'image' && (
        <SettingsForm title="Source" description="L'image à lancer." onSubmit={(values) => save(toChanges(values))}>
          <TextInput label="Image" name="image" defaultValue={config.image} className="font-mono" required />
        </SettingsForm>
      )}
      {kind === 'compose' && (
        <SettingsForm
          title="Fichier Compose"
          description="Chaque conteneur garde les limites indiquées ici."
          onSubmit={(values) => save(toChanges(values))}
        >
          <TextArea label="Contenu" name="compose" defaultValue={service.compose} className="min-h-72" />
        </SettingsForm>
      )}
      {kind !== 'compose' && (
        <SettingsForm title="Ressources" description="Les plafonds de ce service." onSubmit={(values) => save(toChanges(values))}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <TextInput
              label="Processeur"
              name="cpu"
              type="number"
              step="0.05"
              min="0.05"
              defaultValue={service.cpu}
              suffix="cœurs"
            />
            <TextInput label="Mémoire" name="memoryMb" type="number" min="32" defaultValue={service.memoryMb} suffix="Mo" />
            {kind !== 'database' && (
              <>
                <TextInput label="Port écouté" name="port" type="number" min="1" max="65535" defaultValue={config.port} />
                <TextInput label="Chemin de contrôle" name="healthPath" defaultValue={config.healthPath ?? '/'} />
              </>
            )}
          </div>
        </SettingsForm>
      )}
      {kind === 'git' && <AutoDeploy service={service} save={save} />}
      <DangerZone service={service} />
    </div>
  )
}

type SettingsFormProps = {
  title: string
  description: string
  onSubmit: (values: FormValues) => Promise<unknown>
  children: React.ReactNode
}

/** Chaque groupe de réglages a son propre bouton d'enregistrement. */
const SettingsForm = ({ title, description, onSubmit, children }: SettingsFormProps) => (
  <Panel title={title} description={description}>
    <Form onSubmit={onSubmit}>
      {children}
      <SubmitButton className="justify-self-end">Enregistrer</SubmitButton>
    </Form>
  </Panel>
)

function AutoDeploy({ service, save }: { service: ServiceDetail; save: TabProps['save'] }) {
  return (
    <Panel title="Déploiement automatique" description="Un push sur la branche déclenche un déploiement.">
      <div className="grid gap-4">
        <SwitchInput
          label={`Déployer à chaque push sur ${service.config.branch}`}
          checked={service.autoDeploy}
          onCheckedChange={(checked) => void runAction(() => save({ autoDeploy: checked }))}
        />
        {service.hook && (
          <div className="grid gap-2 text-sm">
            <p>Dans GitHub, GitLab ou Gitea, ajoutez ce webhook au format JSON pour l'événement « push ».</p>
            <span className="text-muted-foreground text-xs">Adresse</span>
            <SecretValue value={service.hook.url} label="Adresse du webhook" />
            <span className="text-muted-foreground text-xs">Secret</span>
            <SecretValue value={service.hook.secret} label="Secret du webhook" secret />
          </div>
        )}
      </div>
    </Panel>
  )
}

function DangerZone({ service }: { service: ServiceDetail }) {
  const remove = async () => {
    const accepted = await confirm({
      title: `Supprimer ${service.name} ?`,
      description: 'Le service, ses volumes et ses sauvegardes seront effacés. Cette action est définitive.',
      actionLabel: 'Supprimer définitivement',
      destructive: true,
      typeToConfirm: service.name,
    })
    if (accepted && (await runAction(() => api.delete(`/services/${service.id}?volumes=supprimer`), 'Service supprimé')))
      navigate()
  }
  return (
    <Panel title="Zone de danger" tone="danger">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground text-sm">La suppression efface aussi les données.</p>
        <Button variant="destructive" onClick={remove}>
          Supprimer le service
        </Button>
      </div>
    </Panel>
  )
}
