import { Autocomplete } from '@base-ui/react/autocomplete'
import { Combobox } from '@base-ui/react/combobox'
import { cn } from 'cn'
import { Check, ChevronsUpDown } from 'lucide-react'
import type { ComponentProps, ComponentType, FocusEvent } from 'react'
import { Input } from '@/components/ui/input'

export type Choice = { value: string; label: string; disabled?: boolean; icon?: ComponentType<{ className?: string }> }

/** Ce que la saisie libre accepte, en plus des propositions. */
export type FreeInput = ComponentProps<typeof Input> & { suffix?: string }

type Props = {
  id?: string
  name?: string
  options: Choice[]
  value: string
  onChange: (value: string) => void
  /** Présent : toute valeur peut être saisie. Absent : on cherche dans la liste. */
  free?: FreeInput
  disabled?: boolean
  placeholder?: string
  className?: string
  'aria-label'?: string
  'aria-labelledby'?: string
  'aria-describedby'?: string
}

const POPUP =
  'bg-popover text-popover-foreground ring-foreground/10 w-(--anchor-width) min-w-48 overflow-hidden rounded-lg shadow-md ring-1 data-empty:has-[[data-none]:empty]:hidden'
const LIST = 'max-h-[min(18rem,var(--available-height))] overflow-y-auto p-1 data-empty:p-0'
const ITEM =
  'data-highlighted:bg-accent data-highlighted:text-accent-foreground flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-40'
const TOGGLE = 'text-muted-foreground absolute inset-y-0 right-0 flex w-8 items-center justify-center'

const selectAll = (event: FocusEvent<HTMLInputElement>) => event.currentTarget.select()

/** Un champ qui propose et qui se filtre en tapant. */
export function Combo({ free, ...props }: Props) {
  return free ? <FreeCombo {...props} free={free} /> : <ListCombo {...props} />
}

function ListCombo({ id, name, options, value, onChange, disabled, placeholder, className, ...aria }: Props) {
  const selected = options.find((option) => option.value === value) ?? null
  const Icon = selected?.icon
  return (
    <Combobox.Root
      items={options}
      value={selected}
      onValueChange={(option) => option && onChange(option.value)}
      isItemEqualToValue={(a: Choice, b: Choice) => a.value === b.value}
      itemToStringLabel={(option: Choice) => option.label}
      disabled={disabled}
    >
      <Combobox.InputGroup className={cn('relative', className)}>
        {Icon && (
          <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center">
            <Icon className="size-4" />
          </span>
        )}
        <Combobox.Input
          id={id}
          placeholder={placeholder}
          onFocus={selectAll}
          render={<Input className={cn('h-9 pr-8', Icon && 'pl-9')} />}
          {...aria}
        />
        <Combobox.Trigger className={TOGGLE} aria-label="Afficher les choix" tabIndex={-1}>
          <ChevronsUpDown className="size-3.5" />
        </Combobox.Trigger>
      </Combobox.InputGroup>
      {name && <input type="hidden" name={name} value={value} />}
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={4} className="isolate z-50">
          <Combobox.Popup className={POPUP}>
            <Combobox.Empty data-none>
              <p className="text-muted-foreground px-3 py-2 text-sm">Aucun résultat</p>
            </Combobox.Empty>
            <Combobox.List className={LIST}>
              {(option: Choice) => (
                <Combobox.Item key={option.value} value={option} disabled={option.disabled} className={ITEM}>
                  {option.icon && <option.icon className="size-4 flex-none" />}
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  <Combobox.ItemIndicator>
                    <Check className="size-4" />
                  </Combobox.ItemIndicator>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  )
}

function FreeCombo({
  id,
  name,
  options,
  value,
  onChange,
  disabled,
  placeholder,
  className,
  free,
  ...aria
}: Props & { free: FreeInput }) {
  const { suffix, className: inputClass, ...input } = free
  // Une valeur déjà choisie ne doit pas cacher les autres propositions.
  const matches = (option: Choice, query: string) => {
    const needle = query.trim().toLowerCase()
    if (!needle || options.some((entry) => entry.value === query)) return true
    return option.label.toLowerCase().includes(needle) || option.value.toLowerCase().includes(needle)
  }
  return (
    <Autocomplete.Root
      items={options}
      value={value}
      onValueChange={onChange}
      itemToStringValue={(option: Choice) => option.value}
      filter={matches}
      openOnInputClick
      disabled={disabled}
    >
      <Autocomplete.InputGroup className={cn('relative', className)}>
        <Autocomplete.Input
          id={id}
          name={name}
          placeholder={placeholder}
          autoComplete="off"
          onFocus={selectAll}
          render={<Input className={cn('h-9 pr-8', suffix && 'pr-20', inputClass)} />}
          {...aria}
          {...input}
        />
        {suffix && (
          <span className="text-muted-foreground pointer-events-none absolute inset-y-0 right-8 flex items-center text-xs">
            {suffix}
          </span>
        )}
        <Autocomplete.Trigger className={TOGGLE} aria-label="Afficher les propositions" tabIndex={-1}>
          <ChevronsUpDown className="size-3.5" />
        </Autocomplete.Trigger>
      </Autocomplete.InputGroup>
      <Autocomplete.Portal>
        <Autocomplete.Positioner sideOffset={4} className="isolate z-50">
          <Autocomplete.Popup className={cn(POPUP, 'data-empty:hidden')}>
            <Autocomplete.List className={LIST}>
              {(option: Choice) => (
                <Autocomplete.Item key={option.value} value={option} disabled={option.disabled} className={ITEM}>
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  {!suffix && option.value && option.value !== option.label && (
                    <span className="text-muted-foreground font-mono text-xs">{option.value}</span>
                  )}
                </Autocomplete.Item>
              )}
            </Autocomplete.List>
          </Autocomplete.Popup>
        </Autocomplete.Positioner>
      </Autocomplete.Portal>
    </Autocomplete.Root>
  )
}
