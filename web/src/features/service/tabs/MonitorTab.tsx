import { ResourceAdvice } from '../ResourceAdvice.tsx'
import { UsageCharts } from '../UsageCharts.tsx'
import type { TabProps } from '../ServicePage.tsx'

export function MonitorTab({ service, reload }: TabProps) {
  return (
    <div className="grid items-start gap-4 @3xl:grid-cols-2">
      <ResourceAdvice service={service} reload={reload} />
      <UsageCharts service={service} />
    </div>
  )
}
