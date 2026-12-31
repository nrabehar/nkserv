// Déploiements en cours sur ce serveur. Une coupure avec la plateforme ne les interrompt pas.
export type DeployEvent = { log?: string; phase?: string }
type Emit = (event: DeployEvent) => void
type Job<T> = { controller: AbortController; emit: Emit; phase?: string; done: Promise<T> }

export class RunningDeployments<T> {
  readonly #jobs = new Map<string, Job<T>>()

  /** Redemandé après une coupure, un déploiement en cours est rejoint : le lancer deux fois doublerait ses conteneurs. */
  start(id: string, emit: Emit, work: (signal: AbortSignal, emit: Emit) => Promise<T>): Promise<T> {
    const current = this.#jobs.get(id)
    if (current) {
      current.emit = emit
      // L'étape a pu changer pendant la coupure.
      if (current.phase) emit({ phase: current.phase })
      return current.done
    }
    const controller = new AbortController()
    const job: Job<T> = { controller, emit, done: undefined as never }
    this.#jobs.set(id, job)
    job.done = work(controller.signal, (event) => {
      if (event.phase) job.phase = event.phase
      job.emit(event)
    }).finally(() => this.#jobs.delete(id))
    return job.done
  }

  cancel(id: string) {
    this.#jobs.get(id)?.controller.abort(new Error('Annulé'))
  }
}
