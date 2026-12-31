// Pendant la restauration d'un volume, le service est arrêté exprès : rien ne doit le relancer sur un volume à moitié écrit.
const restoring = new Set<string>()

export function assertNotRestoring(serviceId: string) {
  if (restoring.has(serviceId)) throw new Error('Une restauration est en cours sur ce service')
}

export async function whileRestoring<T>(serviceId: string, work: () => Promise<T>): Promise<T> {
  assertNotRestoring(serviceId)
  restoring.add(serviceId)
  try {
    return await work()
  } finally {
    restoring.delete(serviceId)
  }
}
