import type { ServiceDetail } from '@/api/types'
import { OptionDialog } from '@/components/common/OptionDialog'
import { useResource } from '@/hooks/useResource'
import { href } from '@/hooks/useRoute'

type Env = { env: Record<string, string> }

/** Les variables reçues du projet et de l'environnement, et celles que ce service remplace. */
export function Inherited({ service, own }: { service: ServiceDetail; own: string }) {
  const { data: project } = useResource<Env>(`/projects/${service.projectId}/env`)
  const { data: environment } = useResource<Env>(`/environments/${service.environmentId}/env`)
  const origins = new Map<string, string>()
  for (const name of Object.keys(project?.env ?? {})) origins.set(name, 'projet')
  for (const name of Object.keys(environment?.env ?? {})) origins.set(name, 'environnement')
  if (!origins.size) return null
  const replaced = new Set(own.split('\n').map((line) => line.split('=')[0]!.trim()))
  return (
    <OptionDialog label="Héritées" summary={String(origins.size)} title="Variables héritées">
      <ul className="divide-y">
        {[...origins].map(([name, origin]) => (
          <li key={name} className="flex items-center justify-between gap-3 py-2">
            <span className="font-mono text-xs break-all">{name}</span>
            <span className="text-muted-foreground text-xs">{replaced.has(name) ? 'remplacée par ce service' : origin}</span>
          </li>
        ))}
      </ul>
      <a
        href={href('projet', service.projectId, service.environmentId, 'variables')}
        className="text-muted-foreground hover:text-foreground text-sm underline"
      >
        Les modifier dans le projet
      </a>
    </OptionDialog>
  )
}
