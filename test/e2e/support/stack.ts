import assert from 'node:assert/strict'
import { type ChildProcess, spawn } from 'node:child_process'
import { once } from 'node:events'
import http from 'node:http'
import { setTimeout as sleep } from 'node:timers/promises'
import { ApiClient } from './api-client.ts'
import { ADMIN, BASE_URL, DEMO, PROXY_PORT, RUN_ID, passwords, serverEnv } from './environment.ts'
import { GitServer } from './git-server.ts'
import { waitFor } from './wait.ts'

const PROGRAMS = { platform: 'src/platform/main.ts', agent: 'src/agent/main.ts' }
const FINISHED = ['live', 'replaced', 'failed', 'canceled']
const PENDING = ['queued', 'building', 'deploying']

/** Plateforme et agent réels, avec un compte de démonstration remis à neuf. */
export class Stack {
  readonly admin = new ApiClient()
  readonly demo = new ApiClient()
  readonly git = new GitServer()
  demoId = ''
  projectId = ''
  /** Limites de l'offre, avant tout ajustement. */
  limits: any
  private readonly processes = new Map<keyof typeof PROGRAMS, ChildProcess>()
  private baseOverrides: object = {}

  async start() {
    this.git.start()
    await this.launch('platform')
    await this.launch('agent')
    await this.admin.expect('POST', '/api/login', { email: ADMIN, password: passwords[ADMIN] })
    await this.demo.expect('POST', '/api/login', { email: DEMO, password: passwords[DEMO] })
    await this.waitForAgent()
    this.demoId = (await this.demo.expect('GET', '/api/me')).id
    // Une exécution interrompue peut avoir laissé le compte suspendu.
    await this.admin.expect('PATCH', `/api/admin/users/${this.demoId}`, {
      overrides: this.baseOverrides,
      paidUntil: null,
      status: 'active',
    })
    await this.removeLeftovers()
    this.limits = (await this.demo.expect('GET', '/api/me')).limits
    this.projectId = (await this.demo.expect('POST', '/api/projects', { name: `e2e-${RUN_ID}` })).id
  }

  async stop() {
    for (const child of this.processes.values()) child.kill()
    await sleep(300)
    this.git.stop()
  }

  /** Ajustements gardés pour toute la suite, par exemple pour lancer des scénarios en parallèle. */
  async setBaseOverrides(overrides: object) {
    this.baseOverrides = { ...this.baseOverrides, ...overrides }
    await this.overrideLimits({})
  }

  async overrideLimits(overrides: object) {
    await this.admin.expect('PATCH', `/api/admin/users/${this.demoId}`, { overrides: { ...this.baseOverrides, ...overrides } })
  }

  /** Date de fin de l'abonnement ; `null` : sans fin. */
  subscribeUntil(paidUntil: Date | null) {
    return this.admin.expect('PATCH', `/api/admin/users/${this.demoId}`, { paidUntil })
  }

  /** Aucun domaine n'est créé d'office : les scénarios qui visitent le site en génèrent un. */
  async createService(input: {
    kind?: string
    port?: number
    compose?: string
    [field: string]: unknown
  }): Promise<{ id: string; deployment: string }> {
    const created = await this.demo.expect('POST', `/api/projects/${this.projectId}/services`, input)
    if (input.kind === 'git' || input.port || input.compose?.includes('ports'))
      await this.demo.expect('POST', `/api/services/${created.id}/domains`, { generate: true })
    return created
  }

  service(id: string) {
    return this.demo.expect('GET', `/api/services/${id}`)
  }

  async deploy(serviceId: string, options: object = {}): Promise<string> {
    return (await this.demo.expect('POST', `/api/services/${serviceId}/deploy`, options)).id
  }

  async remove(serviceId: string) {
    await this.demo.expect('DELETE', `/api/services/${serviceId}?volumes=supprimer`)
  }

  waitForEnd(serviceId: string, deploymentId: string, timeoutMs = 240_000): Promise<any> {
    return waitFor(
      `déploiement ${deploymentId}`,
      async () => {
        const { deployments } = await this.service(serviceId)
        const deployment = deployments.find((d: any) => d.id === deploymentId)
        return FINISHED.includes(deployment?.status) && deployment
      },
      timeoutMs,
    )
  }

  async waitForLive(serviceId: string, deploymentId: string) {
    const deployment = await this.waitForEnd(serviceId, deploymentId)
    if (deployment.status !== 'live')
      assert.fail(`${deployment.status} : ${deployment.error}\n${await this.deploymentLog(deploymentId)}`)
    return deployment
  }

  /** Journal reçu jusqu'à sa fin, ou pendant `maxMs` si le déploiement continue. */
  async deploymentLog(deploymentId: string, maxMs = 1500): Promise<string> {
    let text = ''
    try {
      const response = await fetch(`${BASE_URL}/api/deployments/${deploymentId}/logs`, {
        headers: { cookie: this.demo.cookie },
        signal: AbortSignal.timeout(maxMs),
      })
      for await (const chunk of response.body!) text += Buffer.from(chunk).toString()
    } catch {
      // Délai atteint : le début du journal suffit.
    }
    return text
  }

  /** Visite un site à travers le proxy. Statut 0 si la connexion échoue. */
  visit(host: string, path = '/'): Promise<{ status: number; body: string }> {
    return new Promise((resolve) => {
      const request = http.get(
        { host: '127.0.0.1', port: PROXY_PORT, path, headers: { host }, agent: false, timeout: 4000 },
        (response) => {
          let body = ''
          response.on('data', (chunk) => (body += chunk))
          response.on('end', () => resolve({ status: response.statusCode!, body }))
        },
      )
      request.on('error', () => resolve({ status: 0, body: '' }))
      request.on('timeout', () => request.destroy())
    })
  }

  async launch(name: keyof typeof PROGRAMS) {
    this.processes.set(
      name,
      spawn(process.execPath, [PROGRAMS[name]], { env: serverEnv, stdio: ['ignore', 'inherit', 'inherit'] }),
    )
    if (name === 'platform') await waitFor('plateforme', async () => (await fetch(`${BASE_URL}/health`)).ok, 45_000)
  }

  /** Coupure brutale, comme une panne : le programme n'a pas le temps de ranger. */
  async crash(name: keyof typeof PROGRAMS) {
    const child = this.processes.get(name)!
    const exited = once(child, 'exit')
    child.kill('SIGKILL')
    await exited
  }

  waitForAgent(online = true) {
    return waitFor(
      'agent',
      async () => (await this.admin.expect('GET', '/api/admin')).servers.some((s: any) => s.online) === online,
    )
  }

  /** Repart d'un compte propre, même après un test interrompu. */
  private async removeLeftovers() {
    for (const project of await this.demo.expect('GET', '/api/projects')) {
      for (const service of project.services) await waitFor('nettoyage', () => this.forceRemove(service.id))
      await this.demo.request('DELETE', `/api/projects/${project.id}`)
    }
  }

  private async forceRemove(serviceId: string): Promise<boolean> {
    const { deployments } = await this.service(serviceId)
    for (const deployment of deployments)
      if (PENDING.includes(deployment.status)) await this.demo.request('POST', `/api/deployments/${deployment.id}/cancel`, {})
    return (await this.demo.request('DELETE', `/api/services/${serviceId}?volumes=supprimer`)).status < 300
  }
}
