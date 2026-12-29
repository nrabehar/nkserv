import type { Plan } from '@/api/types'

export type PaymentMethod = { name: string; account: string; holder: string }

export type PaymentRequest = {
  id: string
  method: string
  amount: number
  reference: string
  status: 'pending' | 'approved' | 'rejected'
  reason: string | null
  plan: string | null
  months: number | null
  paidUntil: string | null
  createdAt: string
}

export type SubscriptionState = 'free' | 'active' | 'grace' | 'expired'

export type Subscription = {
  planId: string
  plan: string
  price: number
  paidUntil: string | null
  state: SubscriptionState
  graceDays: number
  plans: (Plan & { tooSmall: string[] })[]
  methods: PaymentMethod[]
  requests: PaymentRequest[]
}
