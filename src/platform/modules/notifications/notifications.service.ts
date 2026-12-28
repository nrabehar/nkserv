import { queryMany } from '../../core/database.ts'

export const notify = (userId: string, dedupe: string, message: string) =>
  queryMany('INSERT INTO notifications(user_id, dedupe, message) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [
    userId,
    dedupe,
    message,
  ])
