export const METRICS = {
  cpu_hours: 'heure de processeur',
  memory_gb_hours: 'Go de mémoire × heure',
  disk_gb_hours: 'Go de disque × heure',
  egress_gb: 'Go sortant',
  build_minutes: 'minute de build',
} as const

export type Metric = keyof typeof METRICS

export const WINDOW_SECONDS = Number(process.env.NKSERV_WINDOW_SEC ?? 300)

export const CURRENT_WINDOW = `to_timestamp(floor(extract(epoch FROM now()) / ${WINDOW_SECONDS}) * ${WINDOW_SECONDS})`
