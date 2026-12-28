import { Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { CopyButton } from './CopyButton.tsx'

type Props = { value: string; secret?: boolean; label: string }

/** Une valeur à copier. Les secrets restent masqués jusqu'à la demande. */
export function SecretValue({ value, secret, label }: Props) {
  const [visible, setVisible] = useState(!secret)
  return (
    <div className="bg-muted/60 flex min-w-0 items-center gap-1 rounded-lg border py-1 pr-1 pl-3">
      <code className="min-w-0 flex-1 font-mono text-xs break-all" aria-label={label}>
        {visible ? value : '•'.repeat(24)}
      </code>
      {secret && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => setVisible(!visible)}
          aria-label={visible ? 'Masquer' : 'Afficher'}
        >
          {visible ? <EyeOff /> : <Eye />}
        </Button>
      )}
      <CopyButton value={value} label={`Copier : ${label}`} />
    </div>
  )
}
