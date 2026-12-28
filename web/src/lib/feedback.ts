import { toast } from 'sonner'

export const notify = (message: string) => toast.success(message)
export const notifyError = (message: string) => toast.error(message)

/** Exécute une action et annonce son résultat. Renvoie vrai si elle a réussi. */
export async function runAction(action: () => Promise<unknown>, success?: string): Promise<boolean> {
  try {
    await action()
    if (success) notify(success)
    return true
  } catch (error) {
    notifyError((error as Error).message)
    return false
  }
}
