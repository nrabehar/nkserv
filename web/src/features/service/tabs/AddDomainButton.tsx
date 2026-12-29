import { Plus } from 'lucide-react'
import { DialogButton } from '@/components/common/DialogButton'
import type { TabProps } from '../ServicePage.tsx'
import { DomainForm } from './DomainDialog.tsx'

type Props = Pick<TabProps, 'service' | 'reload'> & { variant?: 'default' | 'outline' }

/** Proposé seulement quand on sait à quel conteneur l'adresse mènera. */
export function AddDomainButton({ service, reload, variant = 'default' }: Props) {
  if (service.access !== 'owner' || !service.configured) return null
  return (
    <DialogButton
      variant={variant}
      size="default"
      label={
        <>
          <Plus /> Ajouter un domaine
        </>
      }
      title="Ajouter un domaine"
    >
      {(close) => <DomainForm service={service} reload={reload} done={close} />}
    </DialogButton>
  )
}
