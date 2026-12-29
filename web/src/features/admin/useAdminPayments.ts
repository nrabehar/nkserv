import { useQuery } from '@tanstack/react-query'
import { api } from '@/api/client'
import type { PaymentMethod, PaymentRequest } from '@/features/subscription/types'

export type AdminPayments = { methods: PaymentMethod[]; requests: (PaymentRequest & { email: string })[] }

export const PAYMENTS_PATH = '/admin/payments'

/** Partagé par la page et la pastille de la barre latérale. */
export const useAdminPayments = (admin: boolean) =>
  useQuery({
    queryKey: [PAYMENTS_PATH],
    queryFn: () => api.get<AdminPayments>(PAYMENTS_PATH),
    enabled: admin,
    refetchInterval: 30_000,
  })

export const usePendingPayments = (admin: boolean) =>
  useAdminPayments(admin).data?.requests.filter((request) => request.status === 'pending').length ?? 0
