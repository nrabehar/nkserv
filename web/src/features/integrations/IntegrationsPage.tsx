import { Bell, ChevronRight, CloudUpload, GitBranch, KeySquare, type LucideIcon, Package } from 'lucide-react'
import type { ComponentType } from 'react'
import { PageHeader } from '@/components/common/PageHeader'
import { BarePanel } from '@/components/common/Panel'
import { Card } from '@/components/ui/card'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { AlertsPanel } from '@/features/account/AlertsPanel'
import { BackupTargetPanel } from '@/features/account/BackupTargetPanel'
import { ForgesPanel } from '@/features/account/ForgesPanel'
import { RegistriesPanel } from '@/features/account/RegistriesPanel'
import { TokensPanel } from '@/features/account/TokensPanel'
import { href, navigate } from '@/hooks/useRoute'
import { type Summary, useSummaries } from './useSummaries.ts'

type Integration = { id: keyof ReturnType<typeof useSummaries>; title: string; icon: LucideIcon; Content: ComponentType }

const INTEGRATIONS: Integration[] = [
  { id: 'depots', title: 'GitHub et GitLab', icon: GitBranch, Content: ForgesPanel },
  { id: 'registres', title: "Registres d'images privés", icon: Package, Content: RegistriesPanel },
  { id: 'sauvegardes', title: 'Copie externe des sauvegardes', icon: CloudUpload, Content: BackupTargetPanel },
  { id: 'alertes', title: 'Alertes', icon: Bell, Content: AlertsPanel },
  { id: 'jetons', title: "Jetons d'API", icon: KeySquare, Content: TokensPanel },
]

/** Une ligne par connexion, avec son état. Le réglage s'ouvre à côté. */
export function IntegrationsPage({ section }: { section?: string }) {
  const summaries = useSummaries()
  const open = INTEGRATIONS.find((integration) => integration.id === section)
  return (
    <>
      <PageHeader title="Intégrations" description="Ce qui relie nkserv à vos autres outils." />
      <Card className="gap-0 py-0">
        <ul className="divide-y">
          {INTEGRATIONS.map((integration) => (
            <Row key={integration.id} integration={integration} summary={summaries[integration.id]} />
          ))}
        </ul>
      </Card>
      <Sheet open={!!open} onOpenChange={(next) => !next && navigate('integrations')}>
        <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
          {open && (
            <>
              <SheetHeader>
                <SheetTitle>{open.title}</SheetTitle>
              </SheetHeader>
              <div className="px-4 pb-6">
                <BarePanel value>
                  <open.Content />
                </BarePanel>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  )
}

function Row({ integration, summary }: { integration: Integration; summary: Summary }) {
  const { id, title, icon: Icon } = integration
  return (
    <li>
      <a
        href={href('integrations', id)}
        className="hover:bg-muted/50 focus-visible:ring-ring/50 flex items-center gap-3 px-4 py-3.5 outline-none focus-visible:ring-3 focus-visible:ring-inset"
      >
        <Icon className="text-muted-foreground size-5 shrink-0" aria-hidden />
        <span className="min-w-0">
          <span className="block text-sm font-medium">{title}</span>
          <span className="text-muted-foreground block truncate text-xs">{summary.text}</span>
        </span>
        <span className="text-muted-foreground ml-auto flex shrink-0 items-center gap-1 text-sm">
          {summary.connected ? 'Gérer' : 'Connecter'}
          <ChevronRight className="size-4" aria-hidden />
        </span>
      </a>
    </li>
  )
}
