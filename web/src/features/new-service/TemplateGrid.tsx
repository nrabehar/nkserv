import { Package } from 'lucide-react'
import type { ReactNode } from 'react'
import { ENGINE_ICONS } from '@/components/common/ServiceIcon'
import { byText, ListView } from '@/components/common/ListView'
import { type Template, TEMPLATES } from './templates.ts'

const TYPES = [
  { value: 'database', label: 'Bases de données' },
  { value: 'image', label: 'Applications' },
  { value: 'compose', label: 'Compose' },
]

type Props = { onPick: (template: Template) => void; actions?: ReactNode; compact?: boolean }

export function TemplateGrid({ onPick, actions, compact }: Props) {
  return (
    <ListView
      bare
      compact={compact}
      pageSize={50}
      items={TEMPLATES}
      itemKey={(template) => template.key}
      search={(template) => `${template.label} ${template.detail}`}
      empty={{ icon: Package, title: 'Aucun modèle' }}
      actions={actions}
      filters={[{ label: 'Type', options: TYPES, match: (template, value) => template.kind === value }]}
      sorts={[
        { label: 'Ordre proposé', compare: () => 0 },
        { label: 'Par nom', compare: byText((template) => template.label) },
      ]}
    >
      {(shown) => (
        <ul className="grid gap-3 p-px sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {shown.map((template) => (
            <li key={template.key} className="bg-card ring-foreground/10 hover:ring-foreground/30 rounded-xl ring-1">
              <button
                type="button"
                onClick={() => onPick(template)}
                className="group flex w-full items-center gap-3 p-4 text-left"
              >
                <span className="bg-muted group-hover:bg-primary group-hover:text-primary-foreground grid size-9 shrink-0 place-items-center rounded-md font-mono text-sm uppercase transition-colors">
                  <Logo template={template} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{template.label}</span>
                  <span className="text-muted-foreground block truncate text-xs">{template.detail}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </ListView>
  )
}

function Logo({ template }: { template: Template }) {
  const Icon = template.kind === 'database' ? ENGINE_ICONS[template.engine] : undefined
  return Icon ? <Icon className="size-5" /> : template.label.slice(0, 2)
}
