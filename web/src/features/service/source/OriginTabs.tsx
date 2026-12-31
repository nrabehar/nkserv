import { cn } from 'cn'
import { Box, GitBranch } from 'lucide-react'
import { SelectInput } from '@/components/common/Form'
import type { Origin, RepositoryOrigin } from './origins.ts'

const KINDS = [
  { value: 'git', label: 'Dépôt', icon: GitBranch },
  { value: 'image', label: 'Image Docker', icon: Box },
] as const
export type Kind = (typeof KINDS)[number]['value']

export function KindTabs({ value, onChange }: { value: Kind; onChange: (value: Kind) => void }) {
  return (
    <div
      role="group"
      aria-label="Type de source"
      className="border-border inline-flex w-fit max-w-full gap-0.5 rounded-lg border p-0.5"
    >
      {KINDS.map(({ value: kind, label, icon: Icon }) => (
        <button
          key={kind}
          type="button"
          aria-pressed={kind === value}
          onClick={() => onChange(kind)}
          className={cn(
            'flex h-8 items-center gap-2 rounded-md px-3 text-sm whitespace-nowrap transition-colors',
            kind === value
              ? 'bg-foreground/10 text-foreground ring-muted-foreground/30 font-medium ring-1'
              : 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground',
          )}
        >
          <Icon className="size-4" /> {label}
        </button>
      ))}
    </div>
  )
}

export const PROVIDERS = [
  { value: 'github', label: 'GitHub' },
  { value: 'gitlab', label: 'GitLab' },
  { value: 'url', label: 'Adresse Git publique' },
]

export function ProviderSelect({ repository }: { repository: RepositoryOrigin }) {
  return (
    <SelectInput
      label="Fournisseur"
      className="w-full sm:w-64"
      options={PROVIDERS}
      value={repository.origin}
      onValueChange={(value) => repository.setOrigin(value as Origin)}
    />
  )
}
