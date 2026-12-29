import { createContext, type ReactNode, useContext } from 'react'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from 'cn'

type Props = {
  title?: ReactNode
  description?: ReactNode
  action?: ReactNode
  footer?: ReactNode
  children?: ReactNode
  className?: string
  tone?: 'danger'
  /** Prend la hauteur qui reste à l'écran. */
  fill?: boolean
}

/** Dans un volet latéral, le volet porte déjà le titre et le cadre. */
export const BarePanel = createContext(false)

/** Un bloc de l'interface : titre, contenu et, en pied, l'action qui le concerne. */
export function Panel({ title, description, action, footer, children, className, tone, fill }: Props) {
  if (useContext(BarePanel))
    return (
      <div className="grid gap-4">
        {description && <p className="text-muted-foreground text-sm">{description}</p>}
        {action && <div className="justify-self-end">{action}</div>}
        {children}
        {footer}
      </div>
    )
  return (
    <Card className={cn(tone === 'danger' && 'ring-destructive/30', fill && 'flex-1', className)}>
      {title && (
        <CardHeader>
          <CardTitle>
            <h2>{title}</h2>
          </CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
          {action && <CardAction>{action}</CardAction>}
        </CardHeader>
      )}
      {children && <CardContent className={cn(fill && 'flex flex-1 flex-col')}>{children}</CardContent>}
      {footer && <CardFooter className="justify-between gap-3">{footer}</CardFooter>}
    </Card>
  )
}
