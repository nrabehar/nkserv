import { ScrollText } from 'lucide-react'
import { useState } from 'react'
import { EmptyState } from '@/components/common/EmptyState'
import { LogViewer } from '@/components/common/LogViewer'
import { Combo } from '@/components/common/Combo'
import type { TabProps } from '../ServicePage.tsx'

const PERIODS = [
  { value: '', label: 'Depuis le début' },
  { value: '15', label: '15 dernières minutes' },
  { value: '60', label: 'Dernière heure' },
  { value: '1440', label: '24 dernières heures' },
]
const TAILS = [200, 1000, 5000].map((value) => ({ value: String(value), label: `${value} lignes` }))

export function LogsTab({ service }: TabProps) {
  const [minutes, setMinutes] = useState('')
  const [tail, setTail] = useState('200')
  const [unit, setUnit] = useState('')
  if (!service.currentDeployment)
    return (
      <EmptyState
        icon={ScrollText}
        title="Pas encore de journaux"
        description="Ils apparaissent après le premier déploiement réussi."
      />
    )
  const units = [...new Set(service.units.map((entry) => entry.unit))]
  const query = new URLSearchParams({ tail, ...(minutes && { minutes }), ...(unit && { unit }) })
  const path = `/services/${service.id}/logs?${query}`
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Combo aria-label="Période" className="w-56" options={PERIODS} value={minutes} onChange={setMinutes} />
        <Combo aria-label="Nombre de lignes" className="w-40" options={TAILS} value={tail} onChange={setTail} />
        {units.length > 1 && (
          <Combo
            aria-label="Conteneur"
            className="w-56"
            options={[{ value: '', label: 'Tous les conteneurs' }, ...units.map((value) => ({ value, label: value }))]}
            value={unit}
            onChange={setUnit}
          />
        )}
      </div>
      <LogViewer fill key={service.currentDeployment + path} path={path} name={service.name} />
    </>
  )
}
