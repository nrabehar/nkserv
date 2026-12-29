import { Combobox } from '@base-ui/react/combobox'
import { Check, X } from 'lucide-react'
import { useId, useState } from 'react'

type Props = { label: string; options: string[]; value: string[]; onChange: (tags: string[]) => void }

const clean = (text: string) => text.toLowerCase().replace(/[^a-z0-9-]/g, '')

/** Des étiquettes : chercher parmi celles qui existent, ou en saisir une nouvelle. */
export function TagsInput({ label, options, value, onChange }: Props) {
  const id = useId()
  const [query, setQuery] = useState('')
  const items = query && !options.includes(query) ? [...options, query] : options
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="text-sm leading-none font-medium">
        {label}
      </label>
      <Combobox.Root
        multiple
        autoHighlight
        items={items}
        value={value}
        onValueChange={(tags: string[]) => {
          onChange(tags)
          setQuery('')
        }}
        inputValue={query}
        onInputValueChange={(text) => setQuery(clean(text))}
      >
        <Combobox.Chips className="border-input focus-within:border-ring focus-within:ring-ring/50 flex min-h-9 flex-wrap items-center gap-1 rounded-lg border px-2 py-1 focus-within:ring-3">
          {value.map((tag) => (
            <Combobox.Chip key={tag} className="bg-muted flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs">
              {tag}
              <Combobox.ChipRemove aria-label={`Retirer ${tag}`}>
                <X className="size-3" />
              </Combobox.ChipRemove>
            </Combobox.Chip>
          ))}
          <Combobox.Input id={id} maxLength={32} className="min-w-24 flex-1 bg-transparent text-sm outline-none" />
        </Combobox.Chips>
        <Combobox.Portal>
          <Combobox.Positioner sideOffset={4} className="isolate z-50">
            <Combobox.Popup className="bg-popover ring-foreground/10 w-(--anchor-width) rounded-lg shadow-md ring-1 data-empty:hidden">
              <Combobox.List className="max-h-60 overflow-y-auto p-1">
                {(tag: string) => (
                  <Combobox.Item
                    key={tag}
                    value={tag}
                    className="data-highlighted:bg-accent flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-sm"
                  >
                    <span className="flex-1">{options.includes(tag) ? tag : `Ajouter « ${tag} »`}</span>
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
    </div>
  )
}
