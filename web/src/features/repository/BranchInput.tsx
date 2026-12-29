import { useId } from 'react'
import { Combo } from '@/components/common/Combo'
import { Spinner } from '@/components/ui/spinner'

type Props = {
  branches: string[]
  value: string
  onChange: (branch: string) => void
  loading: boolean
  error: string
}

/** La liste vient du dépôt ; une autre branche peut être saisie. */
export function BranchInput({ branches, value, onChange, loading, error }: Props) {
  const id = useId()
  return (
    <div className="grid content-start gap-2">
      <label htmlFor={id} className="flex items-center gap-2 text-sm leading-none font-medium">
        Branche {loading && <Spinner />}
      </label>
      <Combo
        id={id}
        name="branch"
        value={value}
        onChange={onChange}
        options={branches.map((branch) => ({ value: branch, label: branch }))}
        free={{ placeholder: 'main' }}
      />
      <p role="status" className="text-muted-foreground text-xs">
        {error ||
          (branches.length
            ? `${branches.length} branche${branches.length > 1 ? 's' : ''} dans ce dépôt.`
            : "Les branches s'affichent dès que l'adresse est saisie.")}
      </p>
    </div>
  )
}
