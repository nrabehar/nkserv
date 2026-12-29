import type { Limits } from '@/api/types'
import type { FormValues } from '@/components/common/Form'
import { PresetSelect } from '@/components/common/PresetSelect'
import { LIMIT_GROUPS, LIMIT_PRESETS } from '@/lib/labels'

type Props = { values?: Partial<Limits>; inherited?: Limits }

export const LimitFields = ({ values, inherited }: Props) => (
  <>
    {LIMIT_GROUPS.map((group) => (
      <fieldset key={group.title} className="grid gap-3">
        <legend className="mb-3 text-sm font-semibold">{group.title}</legend>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
          {group.limits.map(([name, label]) => (
            <PresetSelect
              key={name}
              label={label}
              name={name}
              presets={LIMIT_PRESETS[name]}
              defaultValue={values?.[name]}
              inherited={inherited?.[name]}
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
