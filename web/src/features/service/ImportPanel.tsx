import { FileUp } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import type { ServiceDetail } from '@/api/types'
import { confirm } from '@/components/common/confirm'
import { Panel } from '@/components/common/Panel'
import { PasteButton } from '@/components/common/PasteButton'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { runAction } from '@/lib/feedback'

const CHUNK = 4 * 1048576
const PREFIXES: Record<string, string> = {
  postgres: 'postgres://',
  mysql: 'mysql://',
  mariadb: 'mysql://',
  mongodb: 'mongodb://',
}

/** `crypto.randomUUID` n'existe pas hors HTTPS. */
const uploadId = () =>
  '00000000-0000-4000-8000-' +
  Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => byte.toString(16).padStart(2, '0')).join('')

export function ImportPanel({ service, reload }: { service: ServiceDetail; reload: () => Promise<unknown> }) {
  const [address, setAddress] = useState('')
  const [progress, setProgress] = useState<number>()
  const [busy, setBusy] = useState(false)
  const engine = service.config.engine ?? ''

  const run = async (source: string, action: () => Promise<void>) => {
    const accepted = await confirm({
      title: 'Importer dans cette base ?',
      description: `Les tables de même nom seront remplacées par celles de ${source}. Une sauvegarde de l'état actuel est faite juste avant.`,
      actionLabel: 'Importer',
      destructive: true,
    })
    if (!accepted) return
    setBusy(true)
    await runAction(action, 'Base importée')
    setBusy(false)
    setProgress(undefined)
    await reload()
  }

  const fromFile = (file: File) =>
    run(file.name, async () => {
      const upload = uploadId()
      for (let offset = 0; offset < file.size; offset += CHUNK) {
        setProgress((offset / file.size) * 100)
        await api.upload(`/services/${service.id}/import/${upload}?offset=${offset}`, file.slice(offset, offset + CHUNK))
      }
      setProgress(undefined)
      await api.post(`/services/${service.id}/import`, { upload })
    })

  return (
    <Panel title="Importer">
      <div className="grid gap-4">
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            void run('la base indiquée', async () => {
              await api.post(`/services/${service.id}/import`, { url: address })
              setAddress('')
            })
          }}
        >
          <Input
            type="password"
            aria-label="Adresse de la base à copier"
            placeholder={`${PREFIXES[engine]}compte:motdepasse@serveur/base`}
            autoComplete="off"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            className="h-9 min-w-0 flex-1 basis-56"
          />
          <PasteButton onPaste={setAddress} />
          <Button type="submit" className="h-9" disabled={busy || !address}>
            Copier la base
          </Button>
        </form>
        <label
          className="hover:bg-muted/50 focus-within:ring-ring grid cursor-pointer place-items-center gap-1 rounded-lg border border-dashed p-5 text-center text-sm focus-within:ring-2"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault()
            const file = event.dataTransfer.files[0]
            if (file && !busy) void fromFile(file)
          }}
        >
          <FileUp className="text-muted-foreground size-5" />
          <span>Déposez un fichier d'export ou choisissez-le</span>
          <span className="text-muted-foreground text-xs">
            {engine === 'mongodb' ? 'Archive mongodump, compressée ou non' : 'Export SQL, compressé ou non'}
            {engine === 'postgres' && ', ou format pg_dump personnalisé'}
          </span>
          <input
            type="file"
            className="sr-only"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void fromFile(file)
            }}
          />
        </label>
        {busy && (
          <div role="status" className="grid gap-2 text-sm">
            <span className="flex items-center gap-2">
              <Spinner /> {progress === undefined ? 'Import en cours' : `Envoi du fichier, ${Math.round(progress)} %`}
            </span>
          </div>
        )}
      </div>
    </Panel>
  )
}
