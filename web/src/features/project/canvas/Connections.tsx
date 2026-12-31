import { cn } from 'cn'
import { memo } from 'react'
import type { ConnectionLine } from './layout.ts'

type Props = { lines: ConnectionLine[]; running: Set<string>; activeId?: string }

/** Les traits entre services : pleins quand les deux marchent, en tirets sinon. */
export const Connections = memo(({ lines, running, activeId }: Props) => (
  <svg aria-hidden className="pointer-events-none absolute top-0 left-0 size-px overflow-visible">
    {lines.map(({ source, target, path, arrow }) => {
      const live = running.has(source) && running.has(target)
      const active = source === activeId || target === activeId
      // Deux services liés dans les deux sens partagent un seul trait.
      const drawn = source > target && lines.some((line) => line.source === target && line.target === source)
      return (
        <g
          key={`${source}-${target}`}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          className={cn(
            'transition-colors',
            active ? 'text-foreground' : live ? 'text-muted-foreground/70' : 'text-muted-foreground/30',
          )}
        >
          {!drawn && <path d={path} strokeDasharray={live ? undefined : '5 5'} />}
          <path
            d="M -7.5 -5 L -1.5 0 L -7.5 5"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            transform={`translate(${arrow.x} ${arrow.y}) rotate(${arrow.angle})`}
          />
        </g>
      )
    })}
  </svg>
))
