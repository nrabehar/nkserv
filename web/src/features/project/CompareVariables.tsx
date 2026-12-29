import { GitCompare } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import type { Environment } from '@/api/types'
import { byText, ListView } from '@/components/common/ListView'
import { Panel } from '@/components/common/Panel'
import { Button } from '@/components/ui/button'
import { runAction } from '@/lib/feedback'

type Values = Record<string, string>[]

/** Repère les variables oubliées ou différentes d'un environnement à l'autre, sans jamais montrer les valeurs. */
export function CompareVariables({ environments }: { environments: Environment[] }) {
  const [values, setValues] = useState<Values>()
  const load = () =>
    runAction(async () => {
      const found = await Promise.all(
        environments.map((entry) => api.get<{ env: Record<string, string> }>(`/environments/${entry.id}/env`)),
      )
      setValues(found.map((answer) => answer.env))
    })

  const names = [...new Set((values ?? []).flatMap((env) => Object.keys(env)))].sort()
  const differs = (name: string) => new Set(values!.map((env) => env[name])).size > 1
  const missing = (name: string) => values!.some((env) => env[name] === undefined)
  return (
    <Panel
      title="Comparer les environnements"
      action={
        <Button variant="outline" size="sm" onClick={load}>
          {values ? 'Actualiser' : 'Comparer'}
        </Button>
      }
    >
      {values && (
        <ListView
          compact
          items={names}
          itemKey={(name) => name}
          search={(name) => name}
          empty={{ icon: GitCompare, title: 'Aucune variable propre à un environnement' }}
          filters={[
            {
              label: 'Écart',
              defaultValue: 'missing',
              options: [
                { value: 'missing', label: 'Variables manquantes' },
                { value: 'differs', label: 'Valeurs différentes' },
              ],
              match: (name, value) => (value === 'missing' ? missing(name) : differs(name)),
            },
          ]}
          columns={[
            { header: 'Variable', className: 'font-mono text-xs', sort: byText((name) => name), cell: (name) => name },
            ...environments.map((entry, index) => ({
              header: entry.name,
              className: 'text-xs',
              cell: (name: string) =>
                values[index]![name] === undefined ? (
                  <span className="text-destructive">Absente</span>
                ) : differs(name) ? (
                  'Définie, valeur propre'
                ) : (
                  <span className="text-muted-foreground">Identique</span>
                ),
            })),
          ]}
        />
      )}
    </Panel>
  )
}
