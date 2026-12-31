import { cn } from 'cn'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, type LucideIcon, Search, SearchX } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Combo } from './Combo.tsx'
import { EmptyState } from './EmptyState.tsx'

export type Filter<T> = {
  label: string
  options: { value: string; label: string }[]
  match: (item: T, value: string) => boolean
  defaultValue?: string
}
export type Sort<T> = { label: string; compare: (a: T, b: T) => number }
export type Column<T> = {
  header: string
  cell: (item: T) => ReactNode
  sort?: (a: T, b: T) => number
  className?: string
}

type Props<T> = {
  items: T[]
  itemKey: (item: T) => string
  /** Texte dans lequel la recherche regarde. */
  search?: (item: T) => string
  filters?: Filter<T>[]
  /** Tris proposés dans un champ, pour les listes sans colonnes. Le premier s'applique d'abord. */
  sorts?: Sort<T>[]
  /** Un tableau ; sinon `children` dessine la page affichée. */
  columns?: Column<T>[]
  children?: (shown: T[]) => ReactNode
  actions?: ReactNode
  empty: { icon: LucideIcon; title: string; description?: ReactNode; children?: ReactNode }
  /** Dans une fenêtre ou un bloc : ne prend pas toute la hauteur. */
  compact?: boolean
  pageSize?: number
  /** Sans cadre, pour une grille de cartes. */
  bare?: boolean
}

const SIZES = [10, 25, 50, 100]
/** En dessous, tout se voit d'un coup : ni recherche, ni filtres. */
const FEW = 5

/** Toute liste se cherche, se filtre, se trie et se feuillette de la même façon. */
export function ListView<T>({
  items,
  itemKey,
  search,
  filters = [],
  sorts,
  columns,
  children,
  actions,
  empty,
  compact,
  pageSize,
  bare,
}: Props<T>) {
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<Record<string, string>>({})
  const [order, setOrder] = useState<{ key: string; down: boolean }>()
  const [page, setPage] = useState(0)
  const [size, setSize] = useState(pageSize ?? (compact ? 10 : 25))

  const valueOf = (filter: Filter<T>) => chosen[filter.label] ?? filter.defaultValue ?? ''
  const needle = query.trim().toLowerCase()
  const found = items.filter(
    (item) =>
      (!needle || !search || search(item).toLowerCase().includes(needle)) &&
      filters.every((filter) => !valueOf(filter) || filter.match(item, valueOf(filter))),
  )
  const column = order && columns?.find((entry) => entry.header === order.key)
  const compare = column
    ? (a: T, b: T) => column.sort!(a, b) * (order!.down ? -1 : 1)
    : (sorts?.find((entry) => entry.label === order?.key) ?? sorts?.[0])?.compare
  const sorted = compare ? [...found].sort(compare) : found
  const pages = Math.max(1, Math.ceil(sorted.length / size))
  const current = Math.min(page, pages - 1)
  const shown = sorted.slice(current * size, (current + 1) * size)

  const few =
    items.length <= FEW && !query && !Object.values(chosen).some(Boolean) && !filters.some((entry) => entry.defaultValue)
  const restart = () => {
    setPage(0)
    setQuery('')
    setChosen(Object.fromEntries(filters.map((filter) => [filter.label, ''])))
  }
  const sortBy = (header: string) => {
    setOrder({ key: header, down: order?.key === header && !order.down })
    setPage(0)
  }

  if (!items.length)
    return (
      <div className={cn('flex flex-col gap-3', !compact && 'flex-1')}>
        {actions && <div className="flex flex-wrap justify-end gap-2">{actions}</div>}
        <div className={cn('grid', !compact && 'min-h-64 flex-1')}>
          <EmptyState {...empty} />
        </div>
      </div>
    )

  const body = !shown.length ? (
    <EmptyState icon={SearchX} title="Aucun résultat">
      <Button variant="outline" size="sm" onClick={restart}>
        Effacer les filtres
      </Button>
    </EmptyState>
  ) : columns ? (
    <table className="w-full text-sm">
      <thead className="bg-card sticky top-0 z-[1] shadow-[0_1px_0_var(--border)]">
        <tr>
          {columns.map((entry) => {
            const active = order?.key === entry.header
            const Arrow = !active ? ArrowUpDown : order.down ? ArrowDown : ArrowUp
            return (
              <th
                key={entry.header}
                aria-sort={active ? (order.down ? 'descending' : 'ascending') : undefined}
                className={cn('app-label h-10 px-4 text-left font-normal whitespace-nowrap', entry.className)}
              >
                {entry.sort ? (
                  <button
                    type="button"
                    className="hover:text-foreground inline-flex items-center gap-1"
                    onClick={() => sortBy(entry.header)}
                  >
                    {entry.header}
                    <Arrow className={cn('size-3', !active && 'opacity-40')} />
                  </button>
                ) : (
                  <span className={cn(entry.header === 'Actions' && 'sr-only')}>{entry.header}</span>
                )}
              </th>
            )
          })}
        </tr>
      </thead>
      <tbody className="divide-y">
        {shown.map((item) => (
          <tr key={itemKey(item)} className="hover:bg-muted">
            {columns.map((entry) => (
              <td key={entry.header} className={cn('px-4 py-3 align-middle', entry.className)}>
                {entry.cell(item)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  ) : (
    children?.(shown)
  )

  const frame = cn(!bare && 'app-sheet')
  return (
    <div className={cn('flex min-w-0 flex-col gap-3', !compact && 'flex-1')}>
      <div className="flex flex-wrap items-center gap-2 empty:hidden">
        {search && !few && (
          <div className="relative min-w-48 flex-1 sm:max-w-sm">
            <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
            <Input
              type="search"
              aria-label="Rechercher"
              placeholder="Rechercher"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setPage(0)
              }}
              className="h-9 pl-9"
            />
          </div>
        )}
        {(few ? [] : filters).map((filter) => (
          <Combo
            key={filter.label}
            aria-label={filter.label}
            className="w-52"
            value={valueOf(filter)}
            onChange={(value) => {
              setChosen({ ...chosen, [filter.label]: value })
              setPage(0)
            }}
            options={[{ value: '', label: `${filter.label} : tout` }, ...filter.options]}
          />
        ))}
        {!few && sorts && sorts.length > 1 && (
          <Combo
            aria-label="Trier"
            className="w-52"
            value={order?.key ?? sorts[0]!.label}
            onChange={(key) => {
              setOrder({ key, down: false })
              setPage(0)
            }}
            options={sorts.map((sort) => ({ value: sort.label, label: sort.label }))}
          />
        )}
        {actions && <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {compact ? (
        <div className={cn('max-h-[50dvh] overflow-auto', frame)}>{body}</div>
      ) : (
        // Le contenu ne pèse pas sur la hauteur : la liste prend ce qui reste et défile chez elle.
        <div className={cn('relative min-h-80 flex-1', frame)}>
          <div className={cn('absolute inset-0 overflow-auto rounded-[inherit]', bare && 'p-px')}>{body}</div>
        </div>
      )}
      {items.length > SIZES[0]! && (
        <div className="text-muted-foreground flex flex-wrap items-center justify-end gap-3 text-xs">
          <span role="status" className="mr-auto tabular-nums">
            {found.length
              ? `${current * size + 1} à ${current * size + shown.length} sur ${found.length}`
              : `0 sur ${items.length}`}
          </span>
          <span>Par page</span>
          <Combo
            aria-label="Lignes par page"
            className="w-24"
            value={String(size)}
            onChange={(value) => {
              setSize(Number(value))
              setPage(0)
            }}
            options={SIZES.map((value) => ({ value: String(value), label: String(value) }))}
          />
          <span className="tabular-nums">
            Page {current + 1} sur {pages}
          </span>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Page précédente"
            disabled={!current}
            onClick={() => setPage(current - 1)}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Page suivante"
            disabled={current >= pages - 1}
            onClick={() => setPage(current + 1)}
          >
            <ChevronRight />
          </Button>
        </div>
      )}
    </div>
  )
}

/** Comparaison de textes et de nombres, dans l'ordre attendu en français. */
export const byText =
  <T,>(read: (item: T) => string) =>
  (a: T, b: T) =>
    read(a).localeCompare(read(b), 'fr')
export const byNumber =
  <T,>(read: (item: T) => number) =>
  (a: T, b: T) =>
    read(a) - read(b)

/** Les valeurs présentes, comme choix d'un filtre. */
export const choicesOf = <T,>(items: T[], read: (item: T) => string, name: (value: string) => string = (value) => value) =>
  [...new Set(items.map(read))]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'fr'))
    .map((value) => ({ value, label: name(value) }))
