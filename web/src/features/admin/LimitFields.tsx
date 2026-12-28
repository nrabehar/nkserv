import type { Limits } from '@/api/types'
import { type FormValues, TextInput } from '@/components/common/Form'
import { LIMIT_GROUPS } from '@/lib/labels'

type Props = { values?: Partial<Limits>; placeholders?: Limits; required?: boolean }

export const LimitFields = ({ values, placeholders, required }: Props) => (
  <>
    {LIMIT_GROUPS.map((group) => (
      <fieldset key={group.title} className="grid gap-3">
        <legend className="mb-3 text-sm font-semibold">{group.title}</legend>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
          {group.limits.map(([name, label]) => (
            <TextInput
              key={name}
              label={label}
              name={name}
              type="number"
              step="any"
              min="0"
              defaultValue={values?.[name] ?? ''}
              placeholder={placeholders && String(placeholders[name])}
              required={required}
            />
          ))}
        </div>
      </fieldset>
    ))}
  </>
)

/** Un champ vide est ignoré : la valeur de l'offre s'applique. */
export const readLimits = (values: FormValues): Partial<Limits> =>
  Object.fromEntries(
    LIMIT_GROUPS.flatMap((group) => group.limits)
      .filter(([name]) => values[name])
      .map(([name]) => [name, Number(values[name])]),
  )
