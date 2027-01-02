import type { ReactNode } from 'react'
import { LogoSymbol } from '@/components/common/Logo'

export function AuthLayout({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-[radial-gradient(var(--border)_1px,transparent_1px)] bg-size-[22px_22px] p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="space-y-2 text-center">
          <LogoSymbol className="mx-auto mb-5 size-12" />
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description && <p className="text-muted-foreground text-sm">{description}</p>}
        </div>
        {children}
      </div>
    </main>
  )
}
