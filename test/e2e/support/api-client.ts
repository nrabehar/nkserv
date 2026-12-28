import assert from 'node:assert/strict'
import { BASE_URL, ORIGIN } from './environment.ts'

type Response = { status: number; body: any }

/** Navigateur minimal : garde le cookie de session et envoie l'origine attendue. */
export class ApiClient {
  cookie = ''

  async request(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
    const response = await fetch(BASE_URL + path, {
      method,
      headers: {
        origin: ORIGIN,
        cookie: this.cookie,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...headers,
      },
      body: body === undefined || typeof body === 'string' ? body : JSON.stringify(body),
    })
    const cookie = response.headers.get('set-cookie')
    if (cookie) this.cookie = cookie.split(';')[0]!
    const text = await response.text()
    try {
      return { status: response.status, body: JSON.parse(text) }
    } catch {
      return { status: response.status, body: text }
    }
  }

  /** Comme `request`, mais exige une réussite et renvoie directement le contenu. */
  async expect(method: string, path: string, body?: unknown) {
    const response = await this.request(method, path, body)
    assert.ok(response.status < 300, `${method} ${path} : ${response.status} ${JSON.stringify(response.body)}`)
    return response.body
  }
}
