import type { ReactNode } from 'react'
import { DialogButton } from './DialogButton.tsx'

/** Une liste de réglages : une ligne par sujet, le détail à la demande. */
export function SettingList({ children }: { children: ReactNode }) {
  return <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">{children}</ul>
}

type Props = { title: string; summary?: ReactNode; action?: string; wide?: boolean; children: ReactNode }

/** Une ligne de réglage : ce qui est en place, et une fenêtre pour le changer. */
export function SettingRow({ title, summary, action = 'Modifier', wide, children }: Props) {
  return (
    <Row title={title} summary={summary}>
      <DialogButton label={action} title={title} wide={wide} aria-label={`${action} : ${title}`}>
        {children}
      </DialogButton>
    </Row>
  )
}

export function Row({ title, summary, children }: { title: string; summary?: ReactNode; children: ReactNode }) {
  return (
    <li className="bg-card ring-foreground/10 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl px-4 py-3 ring-1">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        {summary && <p className="text-muted-foreground truncate text-xs">{summary}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </li>
  )
}
