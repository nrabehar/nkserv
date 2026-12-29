export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** Émis quand la session n'est plus valide : l'application revient à la connexion. */
export const SESSION_LOST = 'nkserv:session-lost'

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? {} : { 'content-type': body instanceof Blob ? 'application/octet-stream' : 'application/json' },
    body: body === undefined || body instanceof Blob ? body : JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))
  if (response.ok) return data as T
  if (response.status === 401 && path !== '/login') window.dispatchEvent(new Event(SESSION_LOST))
  throw new ApiError(response.status, data.error ?? 'Le serveur ne répond pas')
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T = unknown>(path: string, body: unknown = {}) => request<T>('POST', path, body),
  put: <T = unknown>(path: string, body: unknown) => request<T>('PUT', path, body),
  patch: <T = unknown>(path: string, body: unknown) => request<T>('PATCH', path, body),
  upload: (path: string, chunk: Blob) => request('PUT', path, chunk),
  delete: <T = unknown>(path: string) => request<T>('DELETE', path),
}
