import { cn } from 'cn'
import { type ReactNode, useId, useState } from 'react'
import { type Choice, Combo, type FreeInput } from './Combo.tsx'

export type Pick = Choice

type Props = {
  label: ReactNode
  name?: string
  options: Pick[]
  defaultValue?: string
  /** Valeur imposée par le parent, par exemple par un modèle choisi ailleurs. */
  value?: string
  hint?: ReactNode
  className?: string
  /** Permet de saisir une valeur absente de la liste. */
  custom?: FreeInput
  onValueChange?: (value: string) => void
}

/** Choisir une proposition ou, si c'est permis, saisir. La valeur part avec le formulaire. */
export function PickInput({ label, name, options, defaultValue, value: imposed, hint, className, custom, onValueChange }: Props) {
  const id = useId()
  const [own, setOwn] = useState(defaultValue ?? options.find((option) => !option.disabled)?.value ?? '')
  const value = imposed ?? own
  const [first] = useState(value)
  const listed = custom || !first || options.some((option) => option.value === first)
  const change = (next: string) => {
    setOwn(next)
    onValueChange?.(next)
  }
  return (
    <div className={cn('grid content-start gap-2', className)}>
      <label htmlFor={id} className="text-sm leading-none font-medium">
        {label}
      </label>
      <Combo
        id={id}
        name={name}
        options={listed ? options : [{ value: first, label: first }, ...options]}
        value={value}
        onChange={change}
        free={custom}
      />
      {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
    </div>
  )
}
