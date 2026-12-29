import type { Template } from './templates.ts'

export type CreateRequest = {
  type: 'application' | 'database' | 'compose' | 'template'
  /** Absent : la fenêtre demande où créer. */
  environmentId?: string
  projectId?: string
  template?: Template
}

let pending: CreateRequest | undefined
const listeners = new Set<() => void>()

export const createRequests = {
  get: () => pending,
  set: (request: CreateRequest | undefined) => {
    pending = request
    for (const listener of listeners) listener()
  },
  subscribe: (listener: () => void) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}

/** Ouvre la fenêtre de création, depuis n'importe quelle page. */
export const createService = (request: CreateRequest) => createRequests.set(request)
