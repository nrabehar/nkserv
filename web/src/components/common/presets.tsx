import type { Limits } from '@/api/types'
import { formatMb, formatNumber } from '@/lib/format'
import type { Pick } from './PickInput.tsx'

const picks = (values: number[], label: (value: number) => string, max = Number.POSITIVE_INFINITY): Pick[] =>
  values.map((value) => ({ value: String(value), label: label(value), disabled: value > max }))

/** Les valeurs au-delà de l'offre restent visibles, mais grisées. */
export const cpuPicks = (limits?: Limits) => picks([0.1, 0.25, 0.5, 1, 2, 4], (v) => formatNumber(v, 2), limits?.cpu)
export const memoryPicks = (limits?: Limits) => picks([64, 128, 256, 512, 1024, 2048, 4096], formatMb, limits?.memoryMb)
export const volumePicks = (limits?: Limits) => picks([256, 512, 1024, 2048, 5120, 10240], formatMb, limits?.diskMb)
export const PORT_PICKS = picks([80, 3000, 5000, 8000, 8080], String)

export const CUSTOM_CPU = { type: 'number', min: '0.05', step: '0.05', suffix: 'cœurs' }
export const CUSTOM_MEMORY = { type: 'number', min: '32', suffix: 'Mo' }
export const CUSTOM_VOLUME = { type: 'number', min: '16', suffix: 'Mo' }
export const CUSTOM_PORT = { type: 'number', min: '1', max: '65535' }
