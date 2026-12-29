import { cn } from 'cn'
import { type ComponentProps, type ReactNode, type SubmitEvent, useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { runAction } from '@/lib/feedback'
import { Combo } from './Combo.tsx'

export type FormValues = Record<string, string>

type FormProps = Omit<ComponentProps<'form'>, 'onSubmit'> & {
  onSubmit: (values: FormValues) => Promise<unknown>
  resetOnSuccess?: boolean
}

export function Form({ onSubmit, resetOnSuccess, className, children, ...props }: FormProps) {
  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    if (form.dataset.busy) return
    form.dataset.busy = 'true'
    const succeeded = await runAction(() => onSubmit(Object.fromEntries(new FormData(form)) as FormValues))
    if (succeeded && resetOnSuccess) form.reset()
    delete form.dataset.busy
  }
  return (
    <form className={cn('group/form grid gap-4', className)} onSubmit={submit} {...props}>
      {children}
    </form>
  )
}

/** Indique le travail en cours et bloque un second envoi. */
export function SubmitButton({ children, onClick, ...props }: ComponentProps<typeof Button>) {
  const [busy, setBusy] = useState(false)
  const watch = (event: Parameters<NonNullable<typeof onClick>>[0]) => {
    onClick?.(event)
    const form = event.currentTarget.form
    if (!form) return
    setTimeout(() => {
      if (!form.dataset.busy) return
      setBusy(true)
      const timer = setInterval(() => {
        if (form.dataset.busy) return
        clearInterval(timer)
        setBusy(false)
      }, 150)
    })
  }
  return (
    <Button type="submit" disabled={busy} onClick={watch} {...props}>
      {busy && <Spinner />}
      {children}
    </Button>
  )
}

type Labelled = { label: ReactNode; hint?: ReactNode; className?: string }
type Wrapped = Labelled & { id: string; children: ReactNode }

function FieldShell({ id, label, hint, className, children }: Wrapped) {
  return (
    <div className={cn('grid content-start gap-2', className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="text-muted-foreground text-xs">
          {hint}
        </p>
      )}
    </div>
  )
}

export function TextInput({
  label,
  hint,
  className,
  suffix,
  ...props
}: Labelled & ComponentProps<typeof Input> & { suffix?: string }) {
  const id = useId()
  return (
    <FieldShell id={id} label={label} hint={hint} className={className}>
      <div className="relative">
        <Input id={id} aria-describedby={hint ? `${id}-hint` : undefined} className={cn('h-9', suffix && 'pr-16')} {...props} />
        {suffix && (
          <span className="text-muted-foreground pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs">
            {suffix}
          </span>
        )}
      </div>
    </FieldShell>
  )
}

export function TextArea({
  label,
  hint,
  className,
  fieldClassName,
  ...props
}: Labelled & ComponentProps<typeof Textarea> & { fieldClassName?: string }) {
  const id = useId()
  return (
    <FieldShell id={id} label={label} hint={hint} className={fieldClassName}>
      <Textarea id={id} spellCheck={false} className={cn('min-h-40 font-mono text-xs', className)} {...props} />
    </FieldShell>
  )
}

export type Option = { value: string; label: string }
type SelectProps = Labelled & {
  name?: string
  options: Option[]
  defaultValue?: string
  value?: string
  onValueChange?: (value: string) => void
}

/** Une liste fermée dans laquelle on cherche en tapant. */
export function SelectInput({ label, hint, className, options, defaultValue, value, name, onValueChange }: SelectProps) {
  const id = useId()
  const [own, setOwn] = useState(defaultValue ?? options[0]?.value ?? '')
  return (
    <FieldShell id={id} label={label} hint={hint} className={className}>
      <Combo
        id={id}
        name={name}
        options={options}
        value={value ?? own}
        onChange={(next) => {
          setOwn(next)
          onValueChange?.(next)
        }}
      />
    </FieldShell>
  )
}

export function SwitchInput({ label, hint, className, ...props }: Labelled & ComponentProps<typeof Switch>) {
  const id = useId()
  return (
    <div className={cn('flex items-start justify-between gap-4 rounded-lg border p-3', className)}>
      <div className="grid gap-1">
        <Label htmlFor={id}>{label}</Label>
        {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
      </div>
      <Switch id={id} {...props} />
    </div>
  )
}

/** Ce qu'un nom de projet, d'environnement ou de service accepte. */
export const SLUG = {
  pattern: '[a-z0-9]([a-z0-9\\-]*[a-z0-9])?',
  maxLength: 32,
  title: 'Minuscules, chiffres et tirets',
  required: true,
}

export const SlugInput = (props: Partial<ComponentProps<typeof TextInput>>) => (
  <TextInput
    label="Nom"
    name="name"
    pattern="[a-z0-9]([a-z0-9\-]*[a-z0-9])?"
    maxLength={32}
    title="Minuscules, chiffres et tirets"
    hint="Minuscules, chiffres et tirets."
    autoComplete="off"
    required
    {...props}
  />
)
