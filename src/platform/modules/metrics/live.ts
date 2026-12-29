// Les dernières mesures de chaque service, en mémoire : la courbe « En direct » ne passe pas par la base.
import { type Sample } from '../../../shared/types.ts'

export type LivePoint = {
  at: string
  cpu: number
  memoryMb: number
  netIn: number
  netOut: number
  diskRead: number
  diskWrite: number
}

const KEPT_MS = 2 * 60_000
const history = new Map<string, LivePoint[]>()

// Pour le conseil de taille : une valeur par minute et par service, sur une journée au plus.
type Minute = { minute: number; cpu: number; count: number; memoryMb: number }
const DAY_MINUTES = 24 * 60
const minutes = new Map<string, Minute[]>()

/** Valeurs d'un conteneur, pas la somme : le conseil porte sur la taille d'une instance. */
export function recordMinute(serviceId: string, cpu: number, memoryMb: number, at = Date.now()) {
  const minute = Math.floor(at / 60_000)
  const list = minutes.get(serviceId) ?? []
  let current = list.at(-1)
  if (current?.minute !== minute) list.push((current = { minute, cpu: 0, count: 0, memoryMb: 0 }))
  current.cpu += cpu
  current.count += 1
  current.memoryMb = Math.max(current.memoryMb, memoryMb)
  while (list[0]!.minute <= minute - DAY_MINUTES - 60) list.shift()
  minutes.set(serviceId, list)
}

/** Pic de mémoire et processeur sous lequel restent 95 % des minutes, depuis le démarrage de la plateforme. */
export function measuredUsage(serviceId: string) {
  const list = minutes.get(serviceId) ?? []
  const cpu = list.map((entry) => entry.cpu / entry.count).sort((a, b) => a - b)
  return {
    minutes: list.length,
    memoryPeakMb: Math.max(0, ...list.map((entry) => entry.memoryMb)),
    cpu: cpu[Math.ceil(cpu.length * 0.95) - 1] ?? 0,
  }
}

/** Additionne les conteneurs de chaque service pour un passage de mesure. */
export function recordLive(
  samples: (Sample & { cpu: number; netIn: number; netOut: number; diskReadRate: number; diskWriteRate: number })[],
) {
  const totals = new Map<string, Omit<LivePoint, 'at'>>()
  for (const sample of samples) {
    const total = totals.get(sample.serviceId) ?? { cpu: 0, memoryMb: 0, netIn: 0, netOut: 0, diskRead: 0, diskWrite: 0 }
    total.cpu += sample.cpu
    total.memoryMb += sample.memoryBytes / 1048576
    total.netIn += sample.netIn
    total.netOut += sample.netOut
    total.diskRead += sample.diskReadRate
    total.diskWrite += sample.diskWriteRate
    totals.set(sample.serviceId, total)
    recordMinute(sample.serviceId, sample.cpu, sample.memoryBytes / 1048576)
  }
  const now = Date.now()
  for (const [serviceId, total] of totals) {
    const points = history.get(serviceId) ?? []
    points.push({ at: new Date(now).toISOString(), ...total })
    while (Date.parse(points[0]!.at) < now - KEPT_MS) points.shift()
    history.set(serviceId, points)
  }
  for (const [serviceId, points] of history) if (Date.parse(points.at(-1)!.at) < now - KEPT_MS) history.delete(serviceId)
}

export const livePoints = (serviceId: string) => history.get(serviceId) ?? []
