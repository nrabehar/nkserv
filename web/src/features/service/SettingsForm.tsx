import { Rocket } from 'lucide-react'
import { type ReactNode, useRef } from 'react'
import { Form, type FormValues, SubmitButton } from '@/components/common/Form'
import { Button } from '@/components/ui/button'
import { Panel } from '@/components/common/Panel'

const NUMBERS = ['cpu', 'memoryMb', 'port', 'replicas']

/** Ne garde que les champs remplis : un champ vide laisse la valeur actuelle. */
export const toChanges = (values: FormValues) =>
  Object.fromEntries(
    Object.entries(values)
      .filter(([, value]) => value !== '')
      .map(([name, value]) => [name, NUMBERS.includes(name) ? Number(value) : value]),
  )

type Props = {
  title?: string
  description?: string
  /** `deploy` : la personne a demandé à déployer aussitôt. */
  onSubmit: (values: FormValues, deploy: boolean) => Promise<unknown>
  /** Au-dessus du formulaire, par exemple le choix de la source. */
  header?: ReactNode
  /** Faux : il manque une étape avant de pouvoir enregistrer. */
  ready?: boolean
  deployable?: boolean
  onCancel?: () => void
  children: ReactNode
}

/** Chaque groupe de réglages a son propre bouton d'enregistrement. */
export function SettingsForm({ title, description, onSubmit, header, ready = true, deployable, onCancel, children }: Props) {
  const deploy = useRef(false)
  return (
    <Panel title={title} description={description}>
      <div className="grid gap-4">
        {header}
        {ready ? (
          <Form onSubmit={(values) => onSubmit(values, deploy.current)}>
            {children}
            <div className="flex flex-wrap justify-end gap-2">
              {onCancel && (
                <Button type="button" variant="ghost" onClick={onCancel}>
                  Annuler
                </Button>
              )}
              <SubmitButton variant={deployable ? 'outline' : 'default'} onClick={() => (deploy.current = false)}>
                Enregistrer
              </SubmitButton>
              {deployable && (
                <SubmitButton onClick={() => (deploy.current = true)}>
                  <Rocket /> Déployer
                </SubmitButton>
              )}
            </div>
          </Form>
        ) : (
          children
        )}
      </div>
    </Panel>
  )
}
