import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import type { Billing } from '@/api/types'
import { Panel } from '@/components/common/Panel'
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart'
import { fillDays } from '@/lib/daily-spend'
import { formatMoney } from '@/lib/format'

const CONFIG = { amount: { label: 'Dépense', color: 'var(--chart-1)' } } satisfies ChartConfig

const shortDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })

export function SpendChart({ days }: { days: Billing['days'] }) {
  const data = fillDays(days)
  const total = data.reduce((sum, day) => sum + day.amount, 0)
  return (
    <Panel title="Dépense par jour" description={`30 derniers jours, ${formatMoney(total, 4)} au total`}>
      <ChartContainer config={CONFIG} className="aspect-auto h-52 w-full">
        <BarChart data={data} accessibilityLayer>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tickFormatter={shortDay} />
          <YAxis tickLine={false} axisLine={false} width={64} tickFormatter={(value: number) => formatMoney(value, 2)} />
          <ChartTooltip
            content={
              <ChartTooltipContent
                labelFormatter={(day) => shortDay(String(day))}
                formatter={(value) => formatMoney(Number(value), 4)}
              />
            }
          />
          <Bar dataKey="amount" fill="var(--color-amount)" radius={3} />
        </BarChart>
      </ChartContainer>
    </Panel>
  )
}
