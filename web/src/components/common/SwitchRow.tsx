import { useId } from 'react'
import { Switch } from '@/components/ui/switch'

type Props = { label: string; description: string; checked: boolean; onCheckedChange: (checked: boolean) => void }

export function SwitchRow({ label, description, checked, onCheckedChange }: Props) {
  const id = useId()
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <label htmlFor={id} className="flex cursor-pointer flex-col gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-muted-foreground text-xs">{description}</span>
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  )
}
