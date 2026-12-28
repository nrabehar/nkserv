import { cn } from 'cn'
import { ArrowDown, Download, Search } from 'lucide-react'
import { type UIEvent, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useLogStream } from '@/hooks/useLogStream'

const BOTTOM_MARGIN = 40

/** À monter avec une `key` égale à `path` pour repartir d'un journal vide. */
export function LogViewer({ path, name }: { path: string; name: string }) {
  const { lines, status } = useLogStream(path)
  const [filter, setFilter] = useState('')
  const [followsEnd, setFollowsEnd] = useState(true)
  const box = useRef<HTMLDivElement>(null)
  const shown = filter ? lines.filter((line) => line.toLowerCase().includes(filter.toLowerCase())) : lines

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
    <div className="overflow-hidden rounded-xl border bg-[oklch(0.14_0_0)] text-[oklch(0.9_0_0)]">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-3 py-2">
        <span role="status" className="flex items-center gap-2 text-xs text-white/60">
          <span className={cn('size-2 rounded-full', status === 'En direct' ? 'animate-pulse bg-emerald-400' : 'bg-white/30')} />
          {status}
        </span>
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
          aria-label="Télécharger le journal"
          onClick={download}
          disabled={!lines.length}
          className="text-white/70 hover:bg-white/10 hover:text-white"
        >
          <Download />
        </Button>
      </div>
      <div className="relative">
        <div
          ref={box}
          onScroll={onScroll}
          tabIndex={0}
          aria-label="Journal"
          className="h-[min(60vh,560px)] overflow-auto p-3 font-mono text-xs leading-5"
        >
          {shown.map((line, index) => (
            <div
              key={index}
              className={cn(
                'break-all whitespace-pre-wrap',
                /error|erreur|échec|fatal/i.test(line) && 'text-red-400',
                line.startsWith('[nkserv]') && 'text-sky-300',
              )}
            >
              {line}
            </div>
          ))}
          {!shown.length && (
            <p className="text-white/50">{filter ? 'Aucune ligne ne correspond.' : "Aucune ligne pour l'instant."}</p>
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
