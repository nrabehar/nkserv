import { Upload } from 'lucide-react'
import { type ReactNode, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { notifyError } from '@/lib/feedback'

const MAX_BYTES = 256 * 1024

/** Charge un fichier texte au lieu de le faire recopier. */
export function FileButton({
  children,
  accept,
  onText,
}: {
  children: ReactNode
  accept?: string
  onText: (text: string) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const read = async (file?: File) => {
    if (!file) return
    if (file.size > MAX_BYTES) return notifyError('Fichier trop grand')
    try {
      onText((await file.text()).replace(/\r\n/g, '\n'))
    } catch (error) {
      notifyError((error as Error).message)
    }
  }
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          void read(event.target.files?.[0])
          event.target.value = ''
        }}
      />
      <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}>
        <Upload /> {children}
      </Button>
    </>
  )
}
