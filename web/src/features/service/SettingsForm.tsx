import type { ReactNode } from 'react'
import { Form, type FormValues, SubmitButton } from '@/components/common/Form'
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
  title: string
  description: string
  onSubmit: (values: FormValues) => Promise<unknown>
  children: ReactNode
}

/** Chaque groupe de réglages a son propre bouton d'enregistrement. */
export const SettingsForm = ({ title, description, onSubmit, children }: Props) => (
  <Panel title={title} description={description}>
    <Form onSubmit={onSubmit}>
      {children}
      <SubmitButton className="justify-self-end">Enregistrer</SubmitButton>
    </Form>
  </Panel>
)
