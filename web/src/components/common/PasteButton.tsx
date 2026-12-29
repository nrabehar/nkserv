import { ClipboardPaste } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { notifyError } from '@/lib/feedback'

export function PasteButton({ onPaste }: { onPaste: (text: string) => void }) {
  const paste = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim()
      if (text) onPaste(text)
    } catch {
      notifyError('Presse-papiers inaccessible : collez avec Ctrl V')
    }
  }
  return (
    <Button type="button" variant="outline" className="h-9" onClick={paste}>
      <ClipboardPaste /> Coller
    </Button>
  )
}
