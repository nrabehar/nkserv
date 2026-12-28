import type { ReactNode } from 'react'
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
}

/** Un bloc de l'interface : titre, contenu et, en pied, l'action qui le concerne. */
export function Panel({ title, description, action, footer, children, className, tone }: Props) {
  return (
    <Card className={cn(tone === 'danger' && 'ring-destructive/30', className)}>
      {title && (
        <CardHeader>
          <CardTitle>
            <h2>{title}</h2>
          </CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
          {action && <CardAction>{action}</CardAction>}
        </CardHeader>
      )}
      {children && <CardContent>{children}</CardContent>}
      {footer && <CardFooter className="justify-between gap-3">{footer}</CardFooter>}
    </Card>
  )
}
