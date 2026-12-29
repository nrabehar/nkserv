import { useId, useState } from 'react'
import { formatNumber } from '@/lib/format'
import { Combo } from './Combo.tsx'

type Props = {
  label: string
  name: string
  presets: number[]
  defaultValue?: number
  /** Affiché quand le champ vide signifie « garder la valeur de l'offre ». */
  inherited?: number
}

/** Des valeurs proposées, ou n'importe quel nombre saisi. */
export function PresetSelect({ label, name, presets, defaultValue, inherited }: Props) {
  const id = useId()
  const values = [...new Set([...presets, ...(defaultValue === undefined ? [] : [defaultValue])])].sort((a, b) => a - b)
  const plan = inherited === undefined ? undefined : `Offre : ${formatNumber(inherited, 2)}`
  const [value, setValue] = useState(() => String(defaultValue ?? (plan ? '' : (values[0] ?? ''))))
  return (
    <div className="grid content-start gap-2">
      <label htmlFor={id} className="text-sm leading-none font-medium">
        {label}
      </label>
      <Combo
        id={id}
        name={name}
        value={value}
        onChange={setValue}
        placeholder={plan}
        options={[
          ...(plan ? [{ value: '', label: plan }] : []),
          ...values.map((entry) => ({ value: String(entry), label: formatNumber(entry, 2) })),
        ]}
        free={{ type: 'number', min: '0', step: 'any' }}
      />
    </div>
  )
}
