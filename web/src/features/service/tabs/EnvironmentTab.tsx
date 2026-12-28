import { Eye, EyeOff, Plus, Trash2, Upload } from 'lucide-react'
import { useState } from 'react'
import { Panel } from '@/components/common/Panel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { parseEnv } from '@/lib/env-file'
import { notifyError, runAction } from '@/lib/feedback'
import type { TabProps } from '../ServicePage.tsx'

type Row = { id: number; name: string; value: string }

let nextId = 0
const toRows = (env: Record<string, string>): Row[] => Object.entries(env).map(([name, value]) => ({ id: nextId++, name, value }))

export function EnvironmentTab({ service, save }: TabProps) {
  // Une saisie en cours ne doit pas être écrasée par le rafraîchissement.
  const [rows, setRows] = useState(() => toRows(service.env))
  const [visible, setVisible] = useState(false)
  const [bulk, setBulk] = useState<string>()
  const [dirty, setDirty] = useState(false)
  const update = (next: Row[]) => {
    setRows(next)
    setDirty(true)
  }
  const edit = (id: number, change: Partial<Row>) => update(rows.map((row) => (row.id === id ? { ...row, ...change } : row)))
  const importBulk = () => {
    try {
      const merged = { ...Object.fromEntries(rows.map((row) => [row.name, row.value])), ...parseEnv(bulk ?? '') }
      update(toRows(merged))
      setBulk(undefined)
    } catch (error) {
      notifyError((error as Error).message)
    }
  }
  const submit = () =>
    runAction(async () => {
      await save({ env: Object.fromEntries(rows.filter((row) => row.name.trim()).map((row) => [row.name.trim(), row.value])) })
      setDirty(false)
    })

  return (
    <Panel
      title="Variables d'environnement"
      description="Chiffrées sur le serveur. Appliquées au prochain déploiement."
      action={
        <Button variant="ghost" size="sm" onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff /> : <Eye />} {visible ? 'Masquer' : 'Afficher'}
        </Button>
      }
      footer={
        <>
          <span className="text-muted-foreground text-xs">{dirty ? 'Modifications non enregistrées' : 'À jour'}</span>
          <Button onClick={submit} disabled={!dirty}>
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="grid gap-2">
        {rows.map((row) => (
          <div key={row.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_auto] gap-2">
            <Input
              aria-label="Nom"
              value={row.name}
              onChange={(event) => edit(row.id, { name: event.target.value })}
              className="h-9 font-mono text-xs"
              placeholder="NOM"
            />
            <Input
              aria-label={`Valeur de ${row.name}`}
              type={visible ? 'text' : 'password'}
              autoComplete="off"
              value={row.value}
              onChange={(event) => edit(row.id, { value: event.target.value })}
              className="h-9 font-mono text-xs"
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Retirer ${row.name || 'la ligne'}`}
              onClick={() => update(rows.filter((other) => other.id !== row.id))}
            >
              <Trash2 />
            </Button>
          </div>
        ))}
        {!rows.length && <p className="text-muted-foreground py-4 text-center text-sm">Aucune variable.</p>}
        <div className="flex gap-2 pt-2">
          <Button variant="outline" size="sm" onClick={() => update([...rows, { id: nextId++, name: '', value: '' }])}>
            <Plus /> Ajouter
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setBulk(bulk === undefined ? '' : undefined)}>
            <Upload /> Coller un fichier .env
          </Button>
        </div>
        {bulk !== undefined && (
          <div className="grid gap-2 pt-2">
            <Textarea
              aria-label="Contenu du fichier .env"
              value={bulk}
              onChange={(event) => setBulk(event.target.value)}
              className="min-h-32 font-mono text-xs"
              placeholder={'NOM=valeur\nAUTRE=valeur'}
            />
            <Button variant="secondary" size="sm" className="w-fit" onClick={importBulk}>
              Importer
            </Button>
          </div>
        )}
      </div>
    </Panel>
  )
}
