import type { Billing } from '@/api/types'
import { Panel } from '@/components/common/Panel'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatMoney, formatNumber } from '@/lib/format'
import { METRIC_LABELS, METRIC_UNITS } from '@/lib/labels'

export function MonthDetail({ billing }: { billing: Billing }) {
  return (
    <Panel title="Détail du mois">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Mesure</TableHead>
            <TableHead className="text-right">Quantité</TableHead>
            <TableHead className="hidden text-right sm:table-cell">Prix actuel</TableHead>
            <TableHead className="text-right">Montant</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {billing.prices.map(({ metric, unitPrice }) => {
            const line = billing.month.find((entry) => entry.metric === metric)
            return (
              <TableRow key={metric}>
                <TableCell>
                  <span className="font-medium">{METRIC_LABELS[metric]}</span>
                  <span className="text-muted-foreground block text-xs">{METRIC_UNITS[metric]}</span>
                </TableCell>
                <TableCell className="text-right font-mono text-xs">{formatNumber(line?.quantity ?? 0, 4)}</TableCell>
                <TableCell className="text-muted-foreground hidden text-right font-mono text-xs sm:table-cell">
                  {formatMoney(unitPrice, 5)}
                </TableCell>
                <TableCell className="text-right font-mono text-xs">{formatMoney(line?.amount ?? 0, 4)}</TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </Panel>
  )
}
