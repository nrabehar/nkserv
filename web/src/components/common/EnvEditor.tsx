import { cn } from 'cn'
import { ChevronDown, Database, Eye, EyeOff, KeyRound, Plus, Upload } from 'lucide-react'
import { type ReactNode, useRef, useState } from 'react'
import { api } from '@/api/client'
import type { ServiceDetail } from '@/api/types'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { envError, maskEnv, parseEnv, upsertEnv } from '@/lib/env-file'
import { notifyError, runAction } from '@/lib/feedback'
import { randomSecret, slugify } from '@/lib/suggest'

const COMMON = ['NODE_ENV=production', 'LOG_LEVEL=info', 'TZ=Indian/Antananarivo']
const SECRETS = ['SECRET_KEY', 'SESSION_SECRET', 'API_KEY']
const MAX_BYTES = 256 * 1024

type Props = {
  value: string
  onChange: (text: string) => void
  /** Bases du même environnement, dont l'adresse peut être branchée en un clic. */
  databases?: { id: string; name: string }[]
  /** Boutons propres à l'écran, à côté de ceux de l'éditeur. */
  actions?: ReactNode
  /** Occupe toute la hauteur qui reste à l'écran. */
  fill?: boolean
}

/** Les variables en texte, une par ligne, comme dans un fichier .env. */
export function EnvEditor({ value, onChange, databases = [], actions, fill }: Props) {
  // Un éditeur vide s'ouvre prêt à coller. Des valeurs existantes restent masquées.
  const [visible, setVisible] = useState(() => !value.trim())
  const area = useRef<HTMLTextAreaElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const error = envError(value)
  const lines = Math.max(value.split('\n').length + 1, 10)

  const importFile = async (chosen?: File) => {
    if (!chosen) return
    if (chosen.size > MAX_BYTES) return notifyError('Fichier trop grand')
    await runAction(async () => {
      const found = parseEnv((await chosen.text()).replace(/\r\n/g, '\n'))
      onChange(Object.entries(found).reduce((text, [name, entry]) => upsertEnv(text, name, entry), value))
    })
  }
  const connect = (database: { id: string; name: string }) =>
    runAction(async () => {
      const { connection } = await api.get<ServiceDetail>(`/services/${database.id}`)
      if (!connection) throw new Error(`${database.name} n'a pas encore d'adresse de connexion`)
      const taken = /^DATABASE_URL=/m.test(value)
      const name = taken ? `${slugify(database.name).replace(/-/g, '_').toUpperCase()}_URL` : 'DATABASE_URL'
      onChange(upsertEnv(value, name, connection))
    })
  const insertSecret = () => {
    const field = area.current
    if (!field) return
    onChange(value.slice(0, field.selectionStart) + randomSecret(32) + value.slice(field.selectionEnd))
  }

  return (
    <div className={fill ? 'flex min-w-0 flex-1 flex-col gap-2' : 'grid min-w-0 gap-2'}>
      <div className="flex flex-wrap items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button type="button" variant="outline" size="sm" />}>
            <Plus /> Insérer <ChevronDown />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-60">
            {databases.map((database) => (
              <DropdownMenuItem key={database.id} onClick={() => connect(database)}>
                <Database /> Adresse de {database.name}
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem onClick={() => file.current?.click()}>
              <Upload /> Fichier .env
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!visible} onClick={insertSecret}>
              <KeyRound /> Valeur aléatoire au curseur
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {SECRETS.map((name) => (
              <DropdownMenuItem
                key={name}
                className="font-mono text-xs"
                onClick={() => onChange(upsertEnv(value, name, randomSecret(32)))}
              >
                {name} généré
              </DropdownMenuItem>
            ))}
            {COMMON.map((line) => {
              const [name, entry] = line.split('=') as [string, string]
              return (
                <DropdownMenuItem
                  key={name}
                  className="font-mono text-xs"
                  onClick={() => onChange(upsertEnv(value, name, entry))}
                >
                  {line}
                </DropdownMenuItem>
              )
            })}
          </DropdownMenuContent>
        </DropdownMenu>
        {actions}
        <Button type="button" variant="ghost" size="sm" className="ml-auto" onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff /> : <Eye />} {visible ? 'Masquer' : 'Modifier les valeurs'}
        </Button>
      </div>
      <input
        ref={file}
        type="file"
        accept=".env,.txt,text/plain"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          void importFile(event.target.files?.[0])
          event.target.value = ''
        }}
      />
      <div className={fill ? 'relative min-h-64 flex-1' : 'contents'}>
        <div
          className={cn(
            'bg-background focus-within:ring-ring/50 flex overflow-y-auto rounded-lg border font-mono text-xs leading-6 focus-within:ring-3',
            fill ? 'absolute inset-0' : 'max-h-[50dvh]',
          )}
        >
          <pre aria-hidden className="text-muted-foreground bg-muted/40 min-h-full border-r px-3 py-2 text-right select-none">
            {Array.from({ length: lines }, (_, index) => index + 1).join('\n')}
          </pre>
          <textarea
            ref={area}
            aria-label="Variables d'environnement, une par ligne"
            aria-invalid={!!error}
            className="min-w-0 flex-1 resize-none overflow-y-hidden bg-transparent px-3 py-2 outline-none"
            rows={lines}
            wrap="off"
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="off"
            placeholder={visible ? 'NOM=valeur' : undefined}
            readOnly={!visible}
            value={visible ? value : maskEnv(value)}
            onChange={(event) => onChange(event.target.value)}
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      )}
    </div>
  )
}
