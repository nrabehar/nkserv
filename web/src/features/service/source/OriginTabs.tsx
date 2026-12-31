import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

const GIT = [
  { value: 'github', label: 'GitHub' },
  { value: 'gitlab', label: 'GitLab' },
  { value: 'url', label: 'Autre dépôt' },
]
const IMAGE = { value: 'image', label: 'Image Docker' }

type Props = { value: string; onChange: (value: string) => void; image?: boolean }

export function OriginTabs({ value, onChange, image }: Props) {
  return (
    <Tabs value={value} onValueChange={(next) => onChange(String(next))}>
      <TabsList className="w-full" aria-label="Provenance">
        {[...GIT, ...(image ? [IMAGE] : [])].map((entry) => (
          <TabsTrigger key={entry.value} value={entry.value}>
            {entry.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}
