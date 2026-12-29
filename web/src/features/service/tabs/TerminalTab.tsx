import '@xterm/xterm/css/xterm.css'
import { RotateCw, SquareTerminal } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { EmptyState } from '@/components/common/EmptyState'
import { SelectInput } from '@/components/common/Form'
import { Button } from '@/components/ui/button'
import type { TabProps } from '../ServicePage.tsx'
import { isRunning } from '../service-state.ts'
import { openTerminalSession } from '../terminal-session.ts'

export function TerminalTab({ service }: TabProps) {
  const units = service.units.map(({ unit }) => unit)
  const [selected, setSelected] = useState(units[0] ?? '')
  const [attempt, setAttempt] = useState(0)
  if (!isRunning(service))
    return <EmptyState icon={SquareTerminal} title="Service arrêté" description="Démarrez le service pour ouvrir un terminal." />
  return (
    <div className="flex flex-1 flex-col gap-3">
      {units.length > 1 && (
        <SelectInput
          label="Conteneur"
          className="max-w-xs"
          options={units.map((unit) => ({ value: unit, label: unit }))}
          value={selected}
          onValueChange={setSelected}
        />
      )}
      <TerminalView
        key={`${selected}:${attempt}`}
        serviceId={service.id}
        unit={selected}
        onReopen={() => setAttempt(attempt + 1)}
      />
    </div>
  )
}

function TerminalView({ serviceId, unit, onReopen }: { serviceId: string; unit: string; onReopen: () => void }) {
  const element = useRef<HTMLDivElement>(null)
  const [closedReason, setClosedReason] = useState('')
  useEffect(() => openTerminalSession(element.current!, serviceId, unit, setClosedReason), [serviceId, unit])
  return (
    <>
      <div className="relative min-h-80 flex-1 overflow-hidden rounded-xl border bg-[#0a0a0a]">
        <div className="absolute inset-0" ref={element} />
      </div>
      {closedReason ? (
        <div className="flex items-center gap-3">
          <span role="status" className="text-muted-foreground text-sm">
            Session fermée : {closedReason}. Une image sans shell ne permet pas de terminal.
          </span>
          <Button variant="outline" size="sm" onClick={onReopen}>
            <RotateCw /> Rouvrir
          </Button>
        </div>
      ) : (
        <p className="text-muted-foreground text-xs">La session se ferme après 15 minutes sans saisie.</p>
      )}
    </>
  )
}
