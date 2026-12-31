import { Dices } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import { DialogButton } from '@/components/common/DialogButton'
import { Form, SubmitButton, TextArea, TextInput } from '@/components/common/Form'
import { SecretValue } from '@/components/common/SecretValue'
import { Row } from '@/components/common/SettingRow'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { notify, runAction } from '@/lib/feedback'
import { randomSecret } from '@/lib/suggest'
import type { TabProps } from '../ServicePage.tsx'

type Props = Pick<TabProps, 'service' | 'reload'>

/** La page montrée aux visiteurs le temps d'une intervention, sans arrêter l'application. */
export function Maintenance({ service, reload }: Props) {
  const { title, message } = service.maintenancePage
  return (
    <Row
      title="Page de maintenance"
      summary={
        service.maintenance ? 'Les visiteurs voient la page à la place du site' : 'Pour fermer le site le temps de travaux'
      }
    >
      <div className="flex items-center gap-3">
        {service.access !== 'viewer' && (
          <DialogButton label="Configurer" title="Page de maintenance">
            {(close) => (
              <Form
                onSubmit={async (values) => {
                  await api.put(`/services/${service.id}/maintenance`, values)
                  close()
                  notify('Page enregistrée')
                  await reload()
                }}
              >
                <TextInput label="Titre" name="title" defaultValue={title} placeholder="Maintenance en cours" maxLength={80} />
                <TextArea
                  label="Message"
                  name="message"
                  defaultValue={message}
                  placeholder="Le site revient bientôt."
                  maxLength={500}
                  className="min-h-24"
                />
                <SubmitButton className="justify-self-end">Enregistrer</SubmitButton>
              </Form>
            )}
          </DialogButton>
        )}
        <Switch
          aria-label="Page de maintenance"
          checked={service.maintenance}
          disabled={service.access === 'viewer'}
          onCheckedChange={(enabled) =>
            void runAction(
              async () => {
                await api.put(`/services/${service.id}/maintenance`, { enabled })
                await reload()
              },
              enabled ? 'Maintenance activée' : 'Site de retour',
            )
          }
        />
      </div>
    </Row>
  )
}

/** Une redirection par ligne : « /ancien /nouveau », suivi de 302 si elle est provisoire. */
const readRedirects = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [from, to, code] = line.split(/\s+/)
      return { from, to, permanent: code !== '302' }
    })

/** Anciennes adresses d'un site refait. Effet immédiat, sans redéploiement. */
export function Redirects({ service, reload }: Props) {
  const { redirects } = service
  const text = redirects.map(({ from, to, permanent }) => `${from} ${to}${permanent ? '' : ' 302'}`).join('\n')
  return (
    <Row
      title="Redirections"
      summary={
        redirects.length
          ? `${redirects.length} chemin${redirects.length > 1 ? 's' : ''} redirigé${redirects.length > 1 ? 's' : ''}`
          : 'Pour envoyer une ancienne page vers la nouvelle'
      }
    >
      {service.access !== 'viewer' && (
        <DialogButton label="Configurer" title="Redirections">
          {(close) => (
            <Form
              onSubmit={async (values) => {
                await api.put(`/services/${service.id}/redirects`, { redirects: readRedirects(values.redirects ?? '') })
                close()
                notify('Redirections enregistrées')
                await reload()
              }}
            >
              <TextArea
                label="Une par ligne : ancien chemin, puis destination"
                name="redirects"
                defaultValue={text}
                placeholder={'/contact.html /contact\n/blog/* https://blog.exemple.org/*\n/promo /offres 302'}
                hint="« /* » prend tout ce qui suit. Ajoutez 302 pour une redirection provisoire."
              />
              <SubmitButton className="justify-self-end">Enregistrer</SubmitButton>
            </Form>
          )}
        </DialogButton>
      )}
    </Row>
  )
}

/** Le navigateur demande l'identifiant et le mot de passe avant d'afficher le site. */
export function Protection({ service, reload }: Props) {
  const { protection } = service
  const owner = service.access === 'owner'
  const save = async (body: object) => {
    await api.put(`/services/${service.id}/protection`, body)
    await reload()
  }
  return (
    <Row
      title="Mot de passe pour les visiteurs"
      summary={
        protection
          ? `Demandé sur toutes les adresses, identifiant « ${protection.user} »`
          : 'Pour réserver le site à quelques personnes'
      }
    >
      <div className="flex items-center gap-3">
        {(owner || protection) && (
          <DialogButton label={owner ? 'Configurer' : 'Voir'} title="Accès au site">
            {(close) => (
              <div className="grid gap-4">
                {protection && (
                  <div className="grid gap-2 text-sm">
                    <span className="text-muted-foreground text-xs">Mot de passe actuel</span>
                    <SecretValue value={protection.password} label="Mot de passe" secret />
                  </div>
                )}
                {owner && <AccessForm user={protection?.user ?? 'acces'} exists={!!protection} save={save} done={close} />}
              </div>
            )}
          </DialogButton>
        )}
        <Switch
          aria-label="Protéger par mot de passe"
          checked={!!protection}
          disabled={!owner}
          onCheckedChange={(enabled) => void runAction(() => save({ enabled }), enabled ? 'Site protégé' : 'Site public')}
        />
      </div>
    </Row>
  )
}

type AccessProps = { user: string; exists: boolean; save: (body: object) => Promise<void>; done: () => void }

function AccessForm({ user, exists, save, done }: AccessProps) {
  const [password, setPassword] = useState('')
  return (
    <Form
      onSubmit={async (values) => {
        await save({ enabled: true, user: values.user, password })
        done()
        notify('Accès enregistré')
      }}
    >
      <TextInput label="Identifiant" name="user" defaultValue={user} autoComplete="off" required />
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
        <TextInput
          label={exists ? 'Nouveau mot de passe' : 'Mot de passe'}
          placeholder={exists ? 'Laisser vide pour le garder' : 'Laisser vide pour en générer un'}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          minLength={10}
          autoComplete="off"
        />
        <Button type="button" variant="outline" className="h-9" onClick={() => setPassword(randomSecret())}>
          <Dices /> Générer
        </Button>
      </div>
      <SubmitButton className="justify-self-end">{exists ? 'Enregistrer' : 'Protéger le site'}</SubmitButton>
    </Form>
  )
}
