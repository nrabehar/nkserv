// Les comptes sur lesquels les clients envoient leur argent, choisis par l'administrateur.
import { queryOne } from '../../core/database.ts'

export type PaymentMethod = { name: string; account: string; holder: string }

export async function paymentMethods(): Promise<PaymentMethod[]> {
  const row = await queryOne("SELECT value FROM settings WHERE key = 'payment_methods'")
  return row?.value ?? []
}

export async function savePaymentMethods(methods: PaymentMethod[]): Promise<void> {
  await queryOne(
    "INSERT INTO settings(key, value) VALUES ('payment_methods', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value RETURNING key",
    [JSON.stringify(methods)],
  )
}
