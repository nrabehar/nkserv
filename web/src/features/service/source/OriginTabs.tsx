import { cn } from 'cn'
import { DockerIcon, GithubIcon, GitIcon, GitlabIcon } from '@/components/common/logos'
import { SelectInput } from '@/components/common/Form'
import { href } from '@/hooks/useRoute'
import type { Origin, RepositoryOrigin } from './origins.ts'

const KINDS = [
  { value: 'git', label: 'Dépôt', icon: GitIcon },
  { value: 'image', label: 'Image Docker', icon: DockerIcon },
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
  { value: 'github', label: 'GitHub', icon: GithubIcon },
  { value: 'gitlab', label: 'GitLab', icon: GitlabIcon },
  { value: 'url', label: 'Adresse Git publique', icon: GitIcon },
]

export function ProviderSelect({ repository }: { repository: RepositoryOrigin }) {
  return (
    <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
      <SelectInput
        label="Fournisseur"
        className="w-full sm:w-64"
        options={PROVIDERS}
        value={repository.origin}
        onValueChange={(value) => repository.setOrigin(value as Origin)}
      />
      <a
        href={href('integrations', 'depots')}
        className="text-muted-foreground hover:text-foreground flex h-9 items-center text-sm hover:underline"
      >
        Connecter un compte
      </a>
    </div>
  )
}
