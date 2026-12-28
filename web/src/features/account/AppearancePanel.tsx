import { Monitor, Moon, Sun } from 'lucide-react'
import { Panel } from '@/components/common/Panel'
import { Button } from '@/components/ui/button'
import { setTheme, useTheme } from '@/hooks/useTheme'

const THEMES = [
  { value: 'light', label: 'Clair', icon: Sun },
  { value: 'dark', label: 'Sombre', icon: Moon },
  { value: 'system', label: 'Système', icon: Monitor },
] as const

export function AppearancePanel() {
  const theme = useTheme()
  return (
    <Panel title="Apparence">
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Thème">
        {THEMES.map(({ value, label, icon: Icon }) => (
          <Button
            key={value}
            variant={theme === value ? 'default' : 'outline'}
            aria-pressed={theme === value}
            onClick={() => setTheme(value)}
          >
            <Icon /> {label}
          </Button>
        ))}
      </div>
    </Panel>
  )
}
