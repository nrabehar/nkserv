import { cn } from 'cn'
import { ArrowDown, Download, Pause, Play, Search } from 'lucide-react'
import { type UIEvent, useEffect, useRef, useState } from 'react'
import { CopyButton } from '@/components/common/CopyButton'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useLogStream } from '@/hooks/useLogStream'
import { type LogLevel, logLevel } from '@/lib/log-level'

const BOTTOM_MARGIN = 40
const LEVELS = [
  { level: 'error', label: 'Erreurs', bar: 'bg-red-400', text: 'text-red-300' },
  { level: 'warn', label: 'Alertes', bar: 'bg-amber-400', text: 'text-amber-200' },
  { level: 'success', label: 'Réussites', bar: 'bg-emerald-400', text: '' },
] as const
const STYLE: Record<LogLevel, { bar: string; text: string; badge: string; name: string }> = {
  error: { ...LEVELS[0], name: 'erreur', badge: 'bg-red-400/15 text-red-300' },
  warn: { ...LEVELS[1], name: 'alerte', badge: 'bg-amber-400/15 text-amber-200' },
  success: { ...LEVELS[2], name: 'réussite', badge: 'bg-emerald-400/15 text-emerald-300' },
  info: { bar: 'bg-sky-500/40', text: '', name: 'info', badge: 'bg-sky-400/10 text-sky-300' },
}
const TOOL = 'text-white/70 hover:bg-white/10 hover:text-white aria-pressed:bg-white/20 aria-pressed:text-white'

/** À monter avec une `key` égale à `path` pour repartir d'un journal vide. */
export function LogViewer({ path, name, fill }: { path: string; name: string; fill?: boolean }) {
  const { lines, status } = useLogStream(path)
  const [filter, setFilter] = useState('')
  const [followsEnd, setFollowsEnd] = useState(true)
  const [only, setOnly] = useState<LogLevel>()
  // En pause, l'affichage garde les lignes du moment ; la réception continue.
  const [frozen, setFrozen] = useState<string[] | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const needle = filter.toLowerCase()
  // Le numéro reste celui du journal complet, même filtré.
  const rows = (frozen ?? lines).map((line, index) => ({ line, number: index + 1, level: logLevel(line) }))
  const shown = rows.filter((row) => (!needle || row.line.toLowerCase().includes(needle)) && (!only || row.level === only))
  const counts = Object.fromEntries(LEVELS.map(({ level }) => [level, rows.filter((row) => row.level === level).length]))

  // Sans liste de dépendances : chaque nouvelle ligne affichée doit faire défiler le journal.
  useEffect(() => {
    if (followsEnd) box.current?.scrollTo({ top: box.current.scrollHeight })
  })

  const onScroll = ({ currentTarget: element }: UIEvent<HTMLDivElement>) =>
    setFollowsEnd(element.scrollHeight - element.scrollTop - element.clientHeight < BOTTOM_MARGIN)

  const download = () => {
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain' }))
    Object.assign(document.createElement('a'), { href: url, download: `${name}.log` }).click()
    URL.revokeObjectURL(url)
  }

  return (
    <div
      className={cn(
        'overflow-hidden rounded-xl border bg-[oklch(0.14_0_0)] text-[oklch(0.9_0_0)]',
        fill && 'flex flex-1 flex-col',
      )}
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-3 py-2">
        <span role="status" className="flex items-center gap-2 text-xs text-white/60">
          <span className={cn('size-2 rounded-full', status === 'En direct' ? 'animate-pulse bg-emerald-400' : 'bg-white/30')} />
          {status}
          <span className="tabular-nums">
            {rows.length} {rows.length > 1 ? 'lignes' : 'ligne'}
          </span>
        </span>
        {LEVELS.filter(({ level }) => counts[level] || only === level).map(({ level, label, bar }) => (
          <Button
            key={level}
            variant="ghost"
            size="sm"
            aria-pressed={only === level}
            onClick={() => setOnly(only === level ? undefined : level)}
            className={cn(TOOL, 'h-7 gap-1.5 text-xs')}
          >
            <span className={cn('size-2 rounded-sm', bar)} />
            {label} <span className="tabular-nums opacity-60">{counts[level]}</span>
          </Button>
        ))}
        <div className="relative ml-auto w-full sm:w-56">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-white/40" />
          <Input
            aria-label="Filtrer le journal"
            placeholder="Filtrer"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            className="h-7 border-white/15 bg-white/5 pl-7 text-xs text-white placeholder:text-white/40"
          />
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={frozen ? 'Reprendre le défilement' : 'Mettre en pause'}
          aria-pressed={!!frozen}
          onClick={() => setFrozen(frozen ? null : lines)}
          className={TOOL}
        >
          {frozen ? <Play /> : <Pause />}
        </Button>
        <span className={TOOL}>
          <CopyButton value={shown.map((row) => row.line).join('\n')} label="Copier les lignes affichées" />
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Télécharger le journal"
          onClick={download}
          disabled={!lines.length}
          className="text-white/70 hover:bg-white/10 hover:text-white"
        >
          <Download />
        </Button>
      </div>
      <div className={cn('relative', fill && 'min-h-80 flex-1')}>
        <div
          ref={box}
          onScroll={onScroll}
          tabIndex={0}
          aria-label="Journal"
          className={cn('overflow-auto p-3 font-mono text-xs leading-5', fill ? 'absolute inset-0' : 'h-[min(60vh,560px)]')}
        >
          {shown.map(({ line, number, level }, index) => (
            <div key={number} className="flex gap-2 hover:bg-white/5">
              <span className="w-10 shrink-0 text-right text-white/30 tabular-nums select-none" aria-hidden>
                {number}
              </span>
              <span className={cn('w-1 shrink-0 rounded-sm', STYLE[level].bar)} aria-hidden />
              {/* L'étiquette n'est répétée que quand le niveau change. */}
              <span className="hidden w-16 shrink-0 sm:block">
                {shown[index - 1]?.level !== level && (
                  <span className={cn('block rounded px-1.5 text-center text-[10px] leading-4', STYLE[level].badge)}>
                    {STYLE[level].name}
                  </span>
                )}
              </span>
              <span
                className={cn(
                  'min-w-0 break-all whitespace-pre-wrap',
                  STYLE[level].text,
                  line.startsWith('[nkserv]') && 'font-semibold',
                )}
              >
                {line.replace(/^\[nkserv\] /, '')}
              </span>
            </div>
          ))}
          {!shown.length && (
            <p className="text-white/50">{filter || only ? 'Aucune ligne ne correspond.' : "Aucune ligne pour l'instant."}</p>
          )}
        </div>
        {!followsEnd && (
          <Button size="sm" variant="secondary" className="absolute right-4 bottom-3" onClick={() => setFollowsEnd(true)}>
            <ArrowDown /> Suivre la fin
          </Button>
        )}
      </div>
    </div>
  )
}
