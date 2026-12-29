// Propose une taille d'après la consommation mesurée. Les valeurs sont celles d'une instance.
export type Usage = {
  minutes: number
  /** Plus haute moyenne sur une minute. */
  memoryPeakMb: number
  /** 95 % des minutes consomment moins que cela. */
  cpu: number
  oomKilled: boolean
}
export type Size = { cpu: number; memoryMb: number }
export type Advice = Size & { reason: 'manque' | 'trop'; memoryPeakMb: number; cpuUsed: number; days: number }

const ENOUGH_TO_GROW = 60
const ENOUGH_TO_SHRINK = 24 * 60
const MEMORY_STEP = 32
const MEMORY_MIN = 64
const CPU_STEP = 0.25

const roundUp = (value: number, step: number) => Math.ceil(value / step - 1e-9) * step

export function advise(size: Size, usage: Usage): Advice | null {
  let { cpu, memoryMb } = size
  let grows = false

  if (usage.oomKilled || (usage.minutes >= ENOUGH_TO_GROW && usage.memoryPeakMb > size.memoryMb * 0.9)) {
    memoryMb = roundUp(size.memoryMb * 1.5, MEMORY_STEP)
    grows = true
  }
  if (usage.minutes >= ENOUGH_TO_GROW && usage.cpu > size.cpu * 0.9) {
    cpu = roundUp(size.cpu * 1.5, CPU_STEP)
    grows = true
  }

  // Réduire demande une journée de mesures, et un écart qui vaut un redéploiement.
  if (!grows && usage.minutes >= ENOUGH_TO_SHRINK) {
    const memory = Math.max(MEMORY_MIN, roundUp(usage.memoryPeakMb * 1.4, MEMORY_STEP))
    if (memory <= size.memoryMb * 0.75) memoryMb = memory
    const processor = Math.max(CPU_STEP, roundUp(usage.cpu * 1.5, CPU_STEP))
    if (processor <= size.cpu * 0.6) cpu = processor
  }

  if (cpu === size.cpu && memoryMb === size.memoryMb) return null
  return {
    cpu,
    memoryMb,
    reason: grows ? 'manque' : 'trop',
    memoryPeakMb: Math.round(usage.memoryPeakMb),
    cpuUsed: Math.round(usage.cpu * 100) / 100,
    days: Math.floor(usage.minutes / (24 * 60)),
  }
}
