import { Search } from 'lucide-react'
import { type ComponentType, useEffect, useRef, useState } from 'react'
import { Panel } from '@/components/common/Panel'
import { SecretValue } from '@/components/common/SecretValue'
import { useResource } from '@/hooks/useResource'
import { LinkedApps } from '../LinkTargets.tsx'
import { useServiceActions } from '../useServiceActions.tsx'
import { allows, type Section, SETTINGS } from '../sections.ts'
import type { TabProps } from '../ServicePage.tsx'
import { AppSource } from '../source/AppSource.tsx'
import { AutoDeploy } from '../source/AutoDeploy.tsx'
import { ComposeFile } from '../source/ComposeFile.tsx'
import { BuildSection } from './BuildSection.tsx'
import { DataTab } from './DataTab.tsx'
import { DomainsTab } from './DomainsTab.tsx'
import { FilesTab } from './FilesTab.tsx'
import { SettingsTab } from './SettingsTab.tsx'
import { TasksTab } from './TasksTab.tsx'

const CONTENT: Record<string, ComponentType<TabProps>> = {
  source: SourceSection,
  construction: BuildSection,
  connexion: ConnectionSection,
  domaines: DomainsTab,
  fichiers: FilesTab,
  donnees: DataTab,
  taches: TasksTab,
  reglages: SettingsTab,
}

/** Tous les réglages sur une page, à filtrer ou à atteindre par leur adresse. */
export function GeneralTab({ target, ...props }: TabProps & { target?: string }) {
  const [query, setQuery] = useState('')
  const [hidden, setHidden] = useState<string[]>([])
  const root = useRef<HTMLDivElement>(null)
  const { kind, domains, configured } = props.service
  // La construction se règle une fois le dépôt choisi. Un Compose fixe ses ressources dans son fichier, et ne dort que s'il a une adresse.
  const empty = kind === 'compose' && !domains.length ? 'reglages' : configured ? '' : 'construction'
  const sections = SETTINGS.filter((section) => section.slug !== empty && allows(props.service, section))
  useEffect(() => {
    if (target) document.getElementById(`reglage-${target}`)?.scrollIntoView({ block: 'start' })
  }, [target])
  const filter = (text: string) => {
    setQuery(text)
    const needle = text.trim().toLowerCase()
    const found = [...(root.current?.querySelectorAll<HTMLElement>('[data-section]') ?? [])]
    setHidden(
      found
        .filter((entry) => needle && !entry.textContent?.toLowerCase().includes(needle))
        .map((entry) => entry.dataset.section!),
    )
  }
  return (
    <div className="grid grid-cols-1 gap-6">
      <label className="app-field text-muted-foreground flex h-9 items-center gap-2 border px-3">
        <Search className="size-3.5 shrink-0" />
        <input
          type="search"
          aria-label="Filtrer les réglages"
          placeholder="Filtrer les réglages…"
          value={query}
          onChange={(event) => filter(event.target.value)}
          className="text-foreground placeholder:text-muted-foreground h-full min-w-0 flex-1 bg-transparent text-sm outline-none"
        />
      </label>
      <div ref={root} className="grid grid-cols-1 gap-10 pb-12">
        {sections.map((section) => (
          <SettingsSection key={section.slug} section={section} hidden={hidden.includes(section.slug)} {...props} />
        ))}
        {hidden.length === sections.length && (
          <p className="text-muted-foreground py-10 text-center text-sm">Aucun réglage ne correspond à « {query} ».</p>
        )}
      </div>
    </div>
  )
}

function SettingsSection({ section, hidden, ...props }: TabProps & { section: Section; hidden: boolean }) {
  const Content = CONTENT[section.slug]!
  return (
    <section id={`reglage-${section.slug}`} data-section={section.slug} hidden={hidden} className="min-w-0 scroll-mt-4">
      <h2 className="app-label pb-3">{section.label}</h2>
      <Content {...props} />
    </section>
  )
}

function SourceSection({ service, save, reload }: TabProps) {
  return (
    <div className="grid grid-cols-1 gap-3">
      {service.config.url && <AutoDeploy service={service} save={save} />}
      {service.kind === 'compose' ? (
        <ComposeFile service={service} save={save} reload={reload} />
      ) : (
        <AppSource service={service} save={save} />
      )}
    </div>
  )
}

function ConnectionSection({ service, reload }: TabProps) {
  const projects = useResource('/projects')
  const { link } = useServiceActions(async () => {
    await Promise.all([reload(), projects.reload()])
  })
  return (
    <div className="grid grid-cols-1 gap-3">
      <LinkedApps service={service} link={link} />
      <Panel title="Adresse de connexion" description="Pour les services du même projet. Elle contient le mot de passe.">
        <SecretValue value={service.connection!} label="Adresse de connexion" secret />
      </Panel>
    </div>
  )
}
