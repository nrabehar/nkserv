import type { ServiceDetail, ServiceSummary } from '@/api/types'

export const isRunning = (service: ServiceSummary) => service.units.length > 0 && service.state !== 'arrêté'

/** L'adresse à montrer : un domaine personnel vérifié avant celui de la plateforme. */
export const mainDomain = ({ domains }: ServiceDetail) =>
  domains.find((d) => d.verified && !d.platform) ?? domains.find((d) => d.verified)
