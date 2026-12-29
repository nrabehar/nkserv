import { ChevronsUpDown, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useSidebar } from '@/components/ui/sidebar'

/** Sur petit écran le menu est caché : ce bouton dit où l'on est et l'ouvre. */
export function SectionSwitch({ label, icon: Icon }: { label: string; icon: LucideIcon }) {
  const { setOpenMobile } = useSidebar()
  return (
    <Button variant="outline" className="w-full justify-between md:hidden" onClick={() => setOpenMobile(true)}>
      <span className="flex items-center gap-2">
        <Icon /> {label}
      </span>
      <ChevronsUpDown className="text-muted-foreground" />
    </Button>
  )
}
