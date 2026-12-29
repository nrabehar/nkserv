import { queryOne } from '../../core/database.ts'
import { deliver } from './delivery.ts'

/** Une même clé n'alerte qu'une fois. L'envoi ne bloque jamais l'appelant. */
export async function notify(userId: string, dedupe: string, message: string): Promise<void> {
  const created = await queryOne(
    'INSERT INTO notifications(user_id, dedupe, message) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id',
    [userId, dedupe, message],
  )
  if (created)
    void deliver(userId, message)
      .then((failures) => failures.forEach((failure) => console.error('alerte :', failure)))
      .catch((error) => console.error('alerte :', error.message))
}
