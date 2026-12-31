import { AppWindow, ArrowRight, Database, Layers, LayoutTemplate } from 'lucide-react'
import { createService } from '@/features/new-service/create-service'

const CHOICES = [
  { type: 'application', icon: AppWindow, title: 'Application', detail: 'Depuis un dépôt Git ou une image Docker.' },
  { type: 'database', icon: Database, title: 'Base de données', detail: 'PostgreSQL, MySQL, MariaDB, MongoDB ou Redis.' },
  { type: 'compose', icon: Layers, title: 'Compose', detail: 'Plusieurs conteneurs depuis un fichier Compose.' },
] as const

export function EmptyCanvas({ environmentId, canCreate }: { environmentId?: string; canCreate: boolean }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center overflow-y-auto p-6">
      <div
        aria-hidden
        className="app-dots pointer-events-none absolute inset-0 mask-[radial-gradient(ellipse_70%_60%_at_50%_50%,black_25%,transparent_100%)]"
      />
      <div className="relative flex w-[720px] max-w-full flex-col gap-6">
        <div className="flex flex-col gap-1.5">
          <h2 className="text-2xl font-medium tracking-[-0.02em]">Déployez votre premier service</h2>
          <p className="text-muted-foreground text-sm">
            {canCreate ? 'Choisissez ce qui tournera ici. Vous en ajouterez d’autres ensuite.' : 'Aucun service pour le moment.'}
          </p>
        </div>
        {canCreate && (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              {CHOICES.map(({ type, icon: Icon, title, detail }) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => createService({ type, environmentId })}
                  className="group border-input bg-card hover:bg-accent flex flex-col gap-6 rounded-lg border p-4 text-left transition-colors"
                >
                  <span className="border-input bg-background text-muted-foreground group-hover:text-foreground flex size-9 items-center justify-center rounded-md border transition-colors">
                    <Icon className="size-4" />
                  </span>
                  <span className="flex flex-col gap-1">
                    <span className="text-sm font-medium">{title}</span>
                    <span className="text-muted-foreground text-[13px] leading-snug">{detail}</span>
                  </span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => createService({ type: 'template', environmentId })}
              className="group border-input bg-card hover:bg-accent flex h-11 items-center gap-3 rounded-lg border px-4 text-left text-sm transition-colors"
            >
              <LayoutTemplate className="text-muted-foreground size-4" />
              <span className="flex-1">Partir d’un modèle</span>
              <ArrowRight className="text-muted-foreground/70 size-3.5" />
            </button>
          </>
        )}
      </div>
    </div>
  )
}
