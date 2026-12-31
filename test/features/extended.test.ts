// Équipes, forge, aperçus, paiement, factures, CLI, e-mail, sauvegardes et constructions PHP et Go.
// La forge, le stockage S3 et le serveur d'e-mail sont imités en local.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHmac, generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, readFileSync } from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { promisify } from 'node:util'
import { pool, queryMany } from '../../src/platform/core/database.ts'
import { presign } from '../../src/platform/core/s3.ts'
import { ApiClient } from '../e2e/support/api-client.ts'
import { BASE_URL, DEMO, docker, GIT_PORT, ORIGIN, passwords, PROXY_PORT, serverEnv } from '../e2e/support/environment.ts'
import { REPOSITORY_URL } from '../e2e/support/git-server.ts'
import { Stack } from '../e2e/support/stack.ts'
import { waitFor } from '../e2e/support/wait.ts'

const FAKE = 'http://127.0.0.1:18079'
const UPDATE_DIR = mkdtempSync(join(tmpdir(), 'nkserv-maj-'))
const keys = { region: 'us-east-1', accessKey: 'essai-acces', secretKey: 'essai-secret-local' }
Object.assign(serverEnv, {
  NKSERV_SMTP_URL: 'smtp://127.0.0.1:18025',
  NKSERV_BACKUP_CHECK_MS: '3000',
  NKSERV_SLEEP_MS: '2000',
  // Réseau lent : une image comme PHP peut mettre près d'une heure à arriver.
  NKSERV_PULL_TIMEOUT_SEC: '3600',
  NKSERV_UPDATE_URL: `http://127.0.0.1:${GIT_PORT}/repo.git`,
  NKSERV_UPDATE_DIR: UPDATE_DIR,
  NKSERV_GITHUB_CLIENT_ID: 'client-essai',
  NKSERV_GITHUB_CLIENT_SECRET: 'secret-essai',
  NKSERV_GITHUB_URL: FAKE,
})

const objects = new Map<string, Buffer>()
const hooks: any[] = []
const tokenRequests: any[] = []
const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
})
/** Ce que « moi » voit chez GitHub : son compte, celui d'un autre, et deux organisations. */
const INSTALLATIONS = [
  { id: 11, account: { id: 1, login: 'moi', type: 'User' } },
  { id: 12, account: { id: 2, login: 'un-autre', type: 'User' } },
  { id: 13, account: { id: 3, login: 'mon-equipe', type: 'Organization' } },
  { id: 14, account: { id: 4, login: 'equipe-ou-je-suis-membre', type: 'Organization' } },
]
const mails: string[] = []

/** Recalcule la signature attendue : une adresse mal signée est refusée, comme chez un vrai stockage. */
function signed(method: string, url: URL): boolean {
  const stamp = url.searchParams.get('X-Amz-Date') ?? ''
  const date = new Date(stamp.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z'))
  const bare = new URL(url.pathname, FAKE)
  return presign(bare, method, keys, Number(url.searchParams.get('X-Amz-Expires')), date) === url.href
}

const fake = http.createServer((request, response) => {
  const chunks: Buffer[] = []
  request.on('data', (chunk) => chunks.push(chunk))
  request.on('end', () => {
    const url = new URL(request.url!, FAKE)
    const body = Buffer.concat(chunks)
    const json = (value: unknown, status = 200) => {
      response.writeHead(status, { 'content-type': 'application/json' })
      response.end(JSON.stringify(value))
    }
    if (url.pathname.startsWith('/sauvegardes/')) {
      if (!signed(request.method!, url)) return json({ error: 'signature' }, 403)
      if (request.method === 'PUT') objects.set(url.pathname, body)
      if (request.method === 'DELETE') objects.delete(url.pathname)
      const found = objects.get(url.pathname)
      if (request.method === 'GET') response.writeHead(found ? 200 : 404)
      return response.end(request.method === 'GET' ? found : undefined)
    }
    if (url.pathname === '/login/oauth/access_token') {
      const known = new URLSearchParams(body.toString()).get('code') === 'bon-code'
      return json(known ? { access_token: 'jeton-github' } : { error: 'bad_verification_code' })
    }
    if (url.pathname === '/api/v3/app-manifests/code-application/conversions')
      return json(
        {
          slug: 'nkserv-essai',
          name: 'nkserv-essai',
          html_url: `${FAKE}/apps/nkserv-essai`,
          client_id: 'Iv1.essai',
          client_secret: 'secret-application',
          pem: privateKey,
          webhook_secret: 'secret-webhook',
          events: ['push', 'pull_request'],
        },
        201,
      )
    if (url.pathname === '/api/v3/user') return json({ id: 1, login: 'moi' })
    if (url.pathname === '/api/v3/user/installations') return json({ installations: INSTALLATIONS })
    if (url.pathname.startsWith('/api/v3/user/memberships/orgs/'))
      return json({ state: 'active', role: url.pathname.endsWith('/mon-equipe') ? 'admin' : 'member' })
    if (url.pathname.endsWith('/access_tokens')) {
      tokenRequests.push({ path: url.pathname, ...(body.length ? JSON.parse(body.toString()) : {}) })
      return json({ token: 'jeton-installation' }, 201)
    }
    if (url.pathname === '/api/v3/installation/repositories')
      return json({
        repositories: [{ full_name: 'moi/projet', clone_url: `${FAKE}/moi/projet.git`, default_branch: 'main', private: true }],
      })
    if (url.pathname === '/api/v3/user/emails') return json([{ email: DEMO, primary: true, verified: true }])
    if (request.headers.authorization !== 'Bearer jeton-forge') return json({}, 401)
    if (url.pathname === '/api/v4/user') return json({ username: 'equipe' })
    if (url.pathname === '/api/v4/projects')
      return json([
        { path_with_namespace: 'equipe/projet', http_url_to_repo: `${FAKE}/equipe/projet.git`, default_branch: 'main' },
      ])
    if (url.pathname.endsWith('/hooks')) {
      hooks.push({ path: url.pathname, ...JSON.parse(body.toString()) })
      return json({ id: 1 }, 201)
    }
    json({}, 404)
  })
})

const smtp = net.createServer((socket) => {
  let data: string | undefined
  socket.on('error', () => {})
  socket.write('220 essai\r\n')
  socket.on('data', (chunk) => {
    const text = chunk.toString()
    if (data !== undefined) {
      data += text
      if (!data.endsWith('\r\n.\r\n')) return
      mails.push(data)
      data = undefined
      return void socket.write('250 ok\r\n')
    }
    if (/^DATA/i.test(text)) {
      data = ''
      return void socket.write('354 go\r\n')
    }
    if (/^QUIT/i.test(text)) return void socket.end('221 bye\r\n')
    socket.write('250 ok\r\n')
  })
})

const stack = new Stack()

before(
  async () => {
    fake.listen(18079, '127.0.0.1')
    smtp.listen(18025, '127.0.0.1')
    await stack.start()
    await stack.setBaseOverrides({ cpu: 3, memoryMb: 1536 })
    // Une exécution interrompue peut avoir laissé un webhook d'alerte qui ne répond plus.
    await stack.demo.expect('PUT', '/api/alerts', { email: false, webhook: '' })
    // Une exécution interrompue peut avoir laissé une connexion.
    for (const connection of await stack.demo.expect('GET', '/api/git/connections'))
      await stack.demo.expect('DELETE', `/api/git/connections/${connection.id}`)
  },
  { timeout: 150_000 },
)

after(async () => {
  await stack.demo.request('PUT', '/api/alerts', { email: false })
  await stack.demo.request('PUT', '/api/backup-target', {})
  await stack.stop()
  fake.close()
  fake.closeAllConnections()
  smtp.close()
  await pool.end()
})

const DOCKERFILE = 'FROM busybox:stable\nCMD ["httpd","-f","-p","3000","-h","/etc"]\n'
const gitService = (name: string, extra: object = {}) => ({
  kind: 'git',
  name,
  url: REPOSITORY_URL,
  branch: 'main',
  port: 3000,
  memoryMb: 64,
  cpu: 0.25,
  ...extra,
})

describe('équipes', { concurrency: 1 }, () => {
  let id = ''
  let task = ''
  const other = () => stack.admin
  const status = async (method: string, path: string, body?: unknown) => (await other().request(method, path, body)).status
  const invite = (role: string) =>
    stack.demo.expect('POST', `/api/projects/${stack.projectId}/members`, { email: 'admin@nkserv.test', role })

  test('un projet non partagé reste introuvable pour les autres', async () => {
    stack.git.commit({ Dockerfile: DOCKERFILE })
    const created = await stack.createService(gitService('partage', { env: { SECRET: 'tres-secret' } }))
    id = created.id
    await stack.waitForLive(id, created.deployment)
    task = (await stack.demo.expect('POST', `/api/services/${id}/tasks`, { name: 't', schedule: '0 3 1 1 *', command: 'env' })).id
    await stack.demo.expect('POST', `/api/tasks/${task}/run`, {})
    assert.equal(await status('GET', `/api/services/${id}`), 404)
    assert.equal(await status('POST', `/api/services/${id}/deploy`, {}), 404)
  })

  test('un lecteur voit l’état sans aucun secret et ne peut rien changer', async () => {
    await invite('viewer')
    const seen = await other().expect('GET', `/api/services/${id}`)
    assert.equal(seen.access, 'viewer')
    assert.doesNotMatch(JSON.stringify(seen), /tres-secret/)
    assert.equal(seen.hook, undefined)
    const tasks = await other().expect('GET', `/api/services/${id}/tasks`)
    assert.doesNotMatch(JSON.stringify(tasks), /tres-secret/)
    assert.equal(await status('GET', `/api/services/${id}/metrics`), 200)
    for (const [method, path, body] of [
      ['POST', `/api/services/${id}/deploy`, {}],
      ['POST', `/api/services/${id}/stop`, {}],
      ['PATCH', `/api/services/${id}`, { env: {} }],
      ['POST', `/api/services/${id}/terminal`, {}],
      ['POST', `/api/tasks/${task}/run`, {}],
    ] as const)
      assert.equal(await status(method, path, body), 403, `${method} ${path}`)
  })

  test('un développeur déploie et modifie les variables, pas les réglages ni le projet', async () => {
    await invite('developer')
    assert.equal((await other().expect('GET', `/api/services/${id}`)).env.SECRET, 'tres-secret')
    await other().expect('PATCH', `/api/services/${id}`, { env: { SECRET: 'change' } })
    const deployment = (await other().expect('POST', `/api/services/${id}/deploy`, {})).id
    await stack.waitForLive(id, deployment)
    assert.equal(await status('PATCH', `/api/services/${id}`, { memoryMb: 128 }), 403)
    assert.equal(await status('DELETE', `/api/services/${id}?volumes=supprimer`), 404)
    assert.equal(await status('DELETE', `/api/projects/${stack.projectId}`), 404)
    assert.equal(await status('GET', `/api/projects/${stack.projectId}/members`), 404)
    assert.equal(await status('POST', `/api/projects/${stack.projectId}/services`, gitService('intrus')), 404)
  })

  test('le retrait coupe l’accès', async () => {
    const me = await other().expect('GET', '/api/me')
    await other().expect('DELETE', `/api/projects/${stack.projectId}/members/${me.id}`)
    assert.equal(await status('GET', `/api/services/${id}`), 404)
    await stack.remove(id)
  })
})

describe('forge et aperçus', { concurrency: 1 }, () => {
  let id = ''
  let secret = ''
  const signal = (action: string, commit: string) => {
    const repo = { full_name: 'equipe/projet' }
    const body = JSON.stringify({
      action,
      number: 7,
      pull_request: { number: 7, head: { ref: 'essai', sha: commit, repo }, base: { repo } },
    })
    return stack.demo.request('POST', `/hooks/${id}`, body, {
      'x-github-event': 'pull_request',
      'x-github-delivery': `${action}-${commit}`,
      'x-hub-signature-256': `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`,
    })
  }
  const previews = async () =>
    (await stack.demo.expect('GET', '/api/projects'))
      .flatMap((project: any) => project.services)
      .filter((service: any) => service.previewOf === id)

  test('liste les dépôts d’une connexion et pose le webhook à la création', async () => {
    const connection = await stack.demo.expect('POST', '/api/git/connections', {
      provider: 'gitlab',
      baseUrl: FAKE,
      token: 'jeton-forge',
    })
    assert.equal(connection.login, 'equipe')
    const [repository] = await stack.demo.expect('GET', `/api/git/connections/${connection.id}/repositories`)
    const created: any = await stack.createService({
      ...gitService('relie'),
      url: repository.url.replace('http:', 'https:'),
      connectionId: connection.id,
      deploy: false,
    })
    assert.equal(created.hookInstalled, true)
    assert.match(hooks[0].url, new RegExp(`/hooks/${created.id}$`))
    assert.equal(hooks[0].merge_requests_events, true)
    await stack.remove(created.id)
    await stack.demo.expect('DELETE', `/api/git/connections/${connection.id}`)
  })

  test('crée un aperçu pour une demande de fusion, puis le retire', async () => {
    stack.git.commit({ Dockerfile: DOCKERFILE })
    const created = await stack.createService(gitService('origine'))
    id = created.id
    await stack.waitForLive(id, created.deployment)
    secret = (await stack.service(id)).hook.secret
    await stack.demo.expect('PUT', `/api/services/${id}/previews`, { enabled: true })
    const commit = stack.git.branch('essai', { Dockerfile: DOCKERFILE })
    const opened = await signal('opened', commit)
    assert.equal(opened.status, 202, JSON.stringify(opened.body))
    const [preview] = await previews()
    assert.equal(preview.config.branch, 'essai')
    await stack.waitForLive(preview.id, opened.body.deployment)
    assert.equal((await signal('closed', commit)).status, 202)
    assert.equal((await previews()).length, 0)
    await stack.remove(id)
  })
})

describe('abonnement', { concurrency: 1 }, () => {
  const subscription = () => stack.demo.expect('GET', '/api/subscription')
  const decide = (id: string, body: object) => stack.admin.request('POST', `/api/admin/payments/${id}`, body)
  const pending = async (reference: string) =>
    (await stack.admin.expect('GET', '/api/admin/payments')).requests.find((entry: any) => entry.reference === reference)

  test('active l’offre après validation seulement, avec un montant calculé par la plateforme', async () => {
    const methods = [{ name: 'MVola', account: '034 00 000 00', holder: 'nkserv' }]
    await stack.admin.expect('PUT', '/api/admin/payments', { methods })
    assert.equal((await stack.demo.request('GET', '/api/admin/payments')).status, 403)
    const initial = await subscription()
    const pro = initial.plans.find((plan: any) => plan.price > 0)
    const free = initial.plans.find((plan: any) => plan.price === 0)
    const declare = (reference: string) =>
      stack.demo.request('POST', '/api/subscription/payments', { planId: pro.id, months: 3, method: 'MVola', reference })
    const reference = `ref-${Date.now().toString(36)}`
    try {
      assert.equal((await declare(reference)).status, 200)
      assert.equal((await declare(reference.toUpperCase())).status, 400)
      assert.equal((await subscription()).planId, initial.planId)
      const request = await pending(reference)
      assert.equal(request.amount, pro.price * 3)
      assert.equal((await decide(request.id, { approve: true })).status, 200)
      assert.equal((await decide(request.id, { approve: true })).status, 400)
      const active = await subscription()
      assert.equal(active.planId, pro.id)
      assert.equal(active.state, 'active')
      const days = (Date.parse(active.paidUntil) - Date.now()) / 86_400_000
      assert.ok(days > 85 && days < 95, `${days} jours`)

      const response = await fetch(`${BASE_URL}/api/subscription/payments/${request.id}/receipt`, {
        headers: { cookie: stack.demo.cookie },
      })
      assert.equal(response.headers.get('content-type'), 'application/pdf')
      assert.ok(
        Buffer.from(await response.arrayBuffer())
          .toString('latin1')
          .startsWith('%PDF-'),
      )

      // Un refus exige un motif et laisse déclarer la même référence à nouveau.
      const refused = `${reference}-bis`
      await declare(refused)
      const other = await pending(refused)
      assert.equal((await decide(other.id, { approve: false })).status, 400)
      assert.equal((await decide(other.id, { approve: false, reason: 'introuvable' })).status, 200)
      assert.equal((await declare(refused)).status, 200)
      await decide((await pending(refused)).id, { approve: false, reason: 'essai' })
    } finally {
      await stack.admin.expect('PATCH', `/api/admin/users/${stack.demoId}`, { planId: free.id })
      await stack.overrideLimits({})
    }
  })
})

describe('e-mail et ligne de commande', { concurrency: 1 }, () => {
  test('envoie un e-mail d’essai au compte', async () => {
    await stack.demo.expect('PUT', '/api/alerts', { email: true })
    await stack.demo.expect('POST', '/api/alerts/test', {})
    assert.match(mails.at(-1)!, new RegExp(`To: ${DEMO}`))
  })

  test('la ligne de commande liste, déploie et lit les variables avec un jeton', async () => {
    stack.git.commit({ Dockerfile: DOCKERFILE })
    const created = await stack.createService(gitService('outil', { env: { CLE: 'cachee' } }))
    await stack.waitForLive(created.id, created.deployment)
    const token = await stack.demo.expect('POST', '/api/tokens', { name: `cli-${Date.now()}`, scope: 'write', days: 1 })
    const env = { ...process.env, NKSERV_URL: BASE_URL, NKSERV_TOKEN: token.token }
    const cli = async (...args: string[]) =>
      (await promisify(execFile)(process.execPath, ['cli/nkserv.ts', ...args], { env, timeout: 200_000 })).stdout
    const project = (await stack.demo.expect('GET', '/api/projects')).find((p: any) => p.id === stack.projectId).name
    assert.match(await cli('projects'), new RegExp(`${project}/outil`))
    await cli('env', `${project}/outil`, 'AUTRE=1')
    const names = await cli('env', `${project}/outil`)
    assert.match(names, /CLE/)
    assert.match(names, /AUTRE/)
    assert.doesNotMatch(names, /cachee/)
    await cli('deploy', `${project}/outil`)
    assert.equal((await stack.service(created.id)).deployments[0].status, 'live')
    await stack.demo.expect('DELETE', `/api/tokens/${token.id}`)
    await stack.remove(created.id)
  })
})

describe('sauvegardes', { concurrency: 1 }, () => {
  for (const engine of ['postgres', 'mysql'])
    test(`${engine} : sauvegarde programmée, copiée hors du serveur, téléchargeable puis retirée`, async () => {
      objects.clear()
      await stack.demo.expect('PUT', '/api/backup-target', { endpoint: FAKE, bucket: 'sauvegardes', ...keys })
      const created = await stack.createService({ kind: 'database', name: `base-${engine}`, engine, memoryMb: 512 })
      await stack.waitForLive(created.id, created.deployment)
      // La base finit de s'initialiser après le démarrage du conteneur.
      await new Promise((ok) => setTimeout(ok, 45_000))
      await stack.demo.expect('PUT', `/api/services/${created.id}/backup-schedule`, { everyHours: 1, keep: 3 })
      const backup = await waitFor(
        'sauvegarde programmée',
        async () =>
          (await stack.service(created.id)).backups.find(
            (entry: any) => entry.status === 'failed' || entry.offsite || entry.offsiteError,
          ),
        90_000,
      )
      assert.equal(backup.status, 'done', backup.error)
      assert.equal(backup.offsite, true, backup.offsiteError)
      const { url } = await stack.demo.expect('GET', `/api/backups/${backup.id}/download`)
      const copy = await (await fetch(url)).text()
      assert.match(copy.slice(0, 200), engine === 'postgres' ? /^PGDMP/ : /MySQL dump/)
      await stack.demo.expect('POST', `/api/backups/${backup.id}/restore`, {})
      await stack.demo.expect('DELETE', `/api/backups/${backup.id}`)
      assert.equal(objects.size, 0)
      await stack.remove(created.id)
    })
})

describe('constructions sans Dockerfile', { concurrency: 1 }, () => {
  const apps = {
    php: { 'index.php': '<?php echo "bonjour php " . PHP_MAJOR_VERSION;\n' },
    go: {
      'go.mod': 'module essai\n\ngo 1.22\n',
      'main.go': `package main

import (
	"fmt"
	"net/http"
	"os"
)

func main() {
	http.HandleFunc("/", func(w http.ResponseWriter, _ *http.Request) { fmt.Fprint(w, "bonjour go") })
	http.ListenAndServe(":"+os.Getenv("PORT"), nil)
}
`,
    },
  }
  for (const [language, files] of Object.entries(apps))
    test(`construit et sert une application ${language}`, async () => {
      stack.git.commit({ Dockerfile: DOCKERFILE })
      stack.git.branch(language, files)
      const created = await stack.createService(gitService(`app-${language}`, { branch: language, memoryMb: 256, cpu: 1 }))
      const deployment = await stack.waitForEnd(created.id, created.deployment, 4_500_000)
      assert.equal(deployment.status, 'live', `${deployment.error}\n${await stack.deploymentLog(created.deployment)}`)
      const host = (await stack.service(created.id)).domains[0].hostname
      await waitFor('site', async () => (await stack.visit(host)).body.includes(`bonjour ${language}`), 60_000)
      await stack.remove(created.id)
    })
})

describe('Compose avec build', { concurrency: 1 }, () => {
  const COMPOSE =
    'services:\n  web:\n    build: ./web\n    ports: ["3000"]\n    mem_limit: 64m\n  travail:\n    build: { context: travail, dockerfile: Dockerfile.run }\n    mem_limit: 64m\n'
  const files = (text: string) => ({
    'web/Dockerfile': 'FROM busybox:stable\nCOPY index.html /www/\nCMD ["httpd","-f","-p","3000","-h","/www"]\n',
    'web/index.html': text,
    'travail/Dockerfile.run': 'FROM busybox:stable\nCMD ["sleep","3600"]\n',
  })

  test('construit chaque image, suit les push et revient en arrière', async () => {
    stack.git.commit({ Dockerfile: DOCKERFILE })
    stack.git.branch('pile', files('version un'))
    const created = await stack.createService({
      kind: 'compose',
      name: 'pile',
      compose: COMPOSE,
      url: REPOSITORY_URL,
      branch: 'pile',
    })
    await stack.waitForLive(created.id, created.deployment)
    const detail = await stack.service(created.id)
    const host = detail.domains[0].hostname
    const sees = (text: string) => waitFor(text, async () => (await stack.visit(host)).body.includes(text), 60_000)
    await sees('version un')

    const commit = stack.git.update('pile', files('version deux'))
    const body = JSON.stringify({ ref: 'refs/heads/pile', after: commit })
    const push = await stack.demo.request('POST', `/hooks/${created.id}`, body, {
      'x-github-event': 'push',
      'x-github-delivery': commit,
      'x-hub-signature-256': `sha256=${createHmac('sha256', detail.hook.secret).update(body).digest('hex')}`,
    })
    assert.equal(push.status, 202, JSON.stringify(push.body))
    await stack.waitForLive(created.id, push.body.deployment)
    await sees('version deux')

    await stack.waitForLive(created.id, await stack.deploy(created.id, { rollbackTo: created.deployment }))
    await sees('version un')
    await stack.remove(created.id)
  })
})

describe('instances, accès protégé et variables partagées', { concurrency: 1 }, () => {
  const DOCKERFILE_PAGE =
    'FROM busybox:stable\nCMD ["sh","-c","mkdir /www && echo \\"$PARTAGE $LOCAL $(hostname)\\" > /www/index.html && exec httpd -f -p 3000 -h /www"]\n'

  test('répartit le trafic entre les instances et exige le mot de passe', async () => {
    stack.git.commit({ Dockerfile: DOCKERFILE_PAGE })
    await stack.demo.expect('PUT', `/api/projects/${stack.projectId}/env`, { env: { PARTAGE: 'commun', LOCAL: 'projet' } })
    const created = await stack.createService(gitService('multi', { env: { LOCAL: 'service' } }))
    await stack.waitForLive(created.id, created.deployment)
    await stack.demo.expect('PATCH', `/api/services/${created.id}`, { replicas: 3 })
    await stack.waitForLive(created.id, await stack.deploy(created.id))
    const host = (await stack.service(created.id)).domains[0].hostname
    const seen = new Set<string>()
    await waitFor('trois instances', async () => seen.add((await stack.visit(host)).body.trim()).size >= 3, 40_000)
    for (const body of seen) assert.match(body, /^commun service /, body)

    await stack.demo.expect('PUT', `/api/services/${created.id}/protection`, { enabled: true })
    await waitFor('refus sans mot de passe', async () => (await stack.visit(host)).status === 401, 20_000)
    const { protection } = await stack.service(created.id)
    const authorization = `Basic ${Buffer.from(`${protection.user}:${protection.password}`).toString('base64')}`
    const status = await new Promise<number>((resolve, reject) => {
      const options = { host: '127.0.0.1', port: PROXY_PORT, headers: { host, authorization }, agent: false as const }
      http.get(options, (response) => resolve(response.resume().statusCode!)).on('error', reject)
    })
    assert.equal(status, 200)
    await stack.demo.expect('PUT', `/api/projects/${stack.projectId}/env`, { env: {} })
    await stack.remove(created.id)
  })
})

describe('connexion GitHub, maintenance, volumes et cache', { concurrency: 1 }, () => {
  test('ouvre une session pour l’adresse vérifiée, seulement avec le bon état', async () => {
    assert.equal((await stack.demo.expect('GET', '/api/auth/providers')).github, true)
    const go = (path: string, cookie = '') => fetch(BASE_URL + path, { redirect: 'manual', headers: { cookie } })
    const start = await go('/api/auth/github')
    const state = new URL(start.headers.get('location')!).searchParams.get('state')!
    const cookie = start.headers.getSetCookie()[0]!.split(';')[0]!
    const forged = await go(`/api/auth/github/callback?code=bon-code&state=${state}`)
    assert.match(forged.headers.get('location')!, /connexion=refusee/)
    const done = await go(`/api/auth/github/callback?code=bon-code&state=${state}`, cookie)
    const session = done.headers.getSetCookie().find((value) => value.startsWith('nkserv='))!
    assert.equal((await go('/api/me', session.split(';')[0])).status, 200)
  })

  test('affiche la page de maintenance puis rend le site', async () => {
    stack.git.commit({ Dockerfile: DOCKERFILE })
    const created = await stack.createService(gitService('vitrine'))
    await stack.waitForLive(created.id, created.deployment)
    const host = (await stack.service(created.id)).domains[0].hostname
    await stack.demo.expect('PUT', `/api/services/${created.id}/maintenance`, { enabled: true })
    await waitFor('maintenance', async () => (await stack.visit(host)).body.includes('Maintenance en cours'), 30_000)
    assert.equal((await stack.visit(host)).status, 503)
    await stack.demo.expect('PUT', `/api/services/${created.id}/maintenance`, { enabled: false })
    await waitFor('retour', async () => (await stack.visit(host)).status !== 503, 30_000)
    await stack.remove(created.id)
  })

  test('sauvegarde un volume, le restaure, puis duplique le projet', async () => {
    stack.git.commit({ Dockerfile: DOCKERFILE })
    const app = await stack.createService(gitService('fichiers', { volumes: [{ name: 'data', path: '/data', sizeMb: 64 }] }))
    await stack.waitForLive(app.id, app.deployment)
    const run = async (name: string, command: string) => {
      const input = { name, schedule: '0 3 1 1 *', command }
      const task = await stack.demo.expect('POST', `/api/services/${app.id}/tasks`, input)
      await stack.demo.expect('POST', `/api/tasks/${task.id}/run`, {})
      const list = (await stack.demo.expect('GET', `/api/services/${app.id}/tasks`)).tasks
      return list.find((entry: any) => entry.id === task.id).lastOutput.trim()
    }
    await run('ecrire', 'echo avant > /data/note')
    const [volume] = (await stack.service(app.id)).volumes
    await stack.demo.expect('POST', `/api/volumes/${volume.id}/backups`, {})
    await run('changer', 'echo apres > /data/note')
    const [backup] = (await stack.service(app.id)).backups
    await stack.demo.expect('POST', `/api/backups/${backup.id}/restore`, {})
    await waitFor('redémarrage', async () => (await stack.service(app.id)).state === 'en marche', 30_000)
    assert.equal(await run('lire', 'cat /data/note'), 'avant')

    const name = `copie-${Date.now().toString(36)}`
    const copy = await stack.demo.expect('POST', `/api/projects/${stack.projectId}/duplicate`, { name })
    const project = (await stack.demo.expect('GET', '/api/projects')).find((entry: any) => entry.id === copy.id)
    assert.deepEqual(
      project.services.map((service: any) => [service.name, service.desired]),
      [['fichiers', 'stopped']],
    )
    await stack.remove(project.services[0].id)
    await stack.demo.expect('DELETE', `/api/projects/${copy.id}`)
    await stack.remove(app.id)
  })

  test('garde le cache de construction d’un déploiement à l’autre', async () => {
    stack.git.commit({
      Dockerfile: 'FROM busybox:stable\nRUN echo long > /etc/marque\nCMD ["httpd","-f","-p","3000","-h","/etc"]\n',
    })
    const created = await stack.createService(gitService('cache'))
    await stack.waitForLive(created.id, created.deployment)
    const again = await stack.deploy(created.id)
    await stack.waitForLive(created.id, again)
    assert.match(await stack.deploymentLog(again), /CACHED/)
    await stack.remove(created.id)
  })
})

describe('invitations, import de base et conseils', { concurrency: 1 }, () => {
  const visitor = (path: string, body: unknown) =>
    fetch(BASE_URL + path, {
      method: 'POST',
      headers: { origin: ORIGIN, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  const tokenOf = (text: string) => /jeton=([\w-]+)/.exec(text)![1]!

  test('invite un compte, puis lui rend son mot de passe par e-mail', async () => {
    const email = `invite-${Date.now().toString(36)}@nkserv.test`
    const planId =
      (await stack.admin.expect('GET', '/api/me')).planId ?? (await stack.admin.expect('GET', '/api/admin')).plans[0].id
    const created = await stack.admin.expect('POST', '/api/admin/users', { email, planId })
    assert.equal(created.sent, true)
    const token = tokenOf(created.link)
    assert.equal((await visitor('/api/auth/reset', { token, password: 'premier-mot-de-passe' })).status, 200)
    assert.equal((await visitor('/api/auth/reset', { token, password: 'second-mot-de-passe' })).status, 400)
    assert.equal((await visitor('/api/login', { email, password: 'premier-mot-de-passe' })).status, 200)

    mails.length = 0
    assert.equal((await visitor('/api/auth/forgot', { email })).status, 200)
    assert.equal((await visitor('/api/auth/forgot', { email: 'personne@nkserv.test' })).status, 200)
    await waitFor('e-mail', async () => mails.length > 0, 15_000)
    assert.equal(mails.length, 1)
    const text = mails[0]!.replaceAll('=\r\n', '').replaceAll('=3D', '=')
    assert.equal((await visitor('/api/auth/reset', { token: tokenOf(text), password: 'nouveau-mot-de-passe' })).status, 200)
    assert.equal((await visitor('/api/login', { email, password: 'premier-mot-de-passe' })).status, 401)
    assert.equal((await visitor('/api/login', { email, password: 'nouveau-mot-de-passe' })).status, 200)
  })

  test('copie une base depuis son adresse, puis depuis un fichier', async () => {
    const database = async (name: string) => {
      const created = await stack.createService({ kind: 'database', name, engine: 'postgres', memoryMb: 192 })
      await stack.waitForLive(created.id, created.deployment)
      return created.id as string
    }
    const source = await database('ancienne')
    const target = await database('nouvelle')
    const sql = async (service: string, command: string) => {
      const input = {
        name: `t${Date.now().toString(36)}`,
        schedule: '0 3 1 1 *',
        command: `psql -U postgres -d app -tAc "${command}"`,
      }
      const task = await stack.demo.expect('POST', `/api/services/${service}/tasks`, input)
      await stack.demo.expect('POST', `/api/tasks/${task.id}/run`, {})
      const list = (await stack.demo.expect('GET', `/api/services/${service}/tasks`)).tasks
      const output = list.find((entry: any) => entry.id === task.id).lastOutput.trim() as string
      await stack.demo.expect('DELETE', `/api/tasks/${task.id}`)
      return output
    }
    for (const service of [source, target])
      await waitFor('base prête', async () => (await sql(service, 'select 1')) === '1', 60_000)
    await sql(source, "create table clients(nom text); insert into clients values ('depuis-adresse')")
    const { connection } = await stack.service(source)
    const wrong = await stack.demo.request('POST', `/api/services/${target}/import`, {
      url: connection.replace(/:[^:@]+@/, ':secret-faux@'),
    })
    assert.ok(wrong.status >= 400)
    assert.doesNotMatch(JSON.stringify(wrong), /secret-faux/)
    await stack.demo.expect('POST', `/api/services/${target}/import`, { url: connection })
    assert.equal(await sql(target, 'select nom from clients'), 'depuis-adresse')

    const upload = '00000000-0000-4000-8000-0123456789ab'
    const dump = "drop table clients; create table clients(nom text); insert into clients values ('depuis-fichier');\n"
    const half = dump.length >> 1
    for (const [offset, part] of [
      [0, dump.slice(0, half)],
      [half, dump.slice(half)],
    ] as const) {
      const sent = await fetch(`${BASE_URL}/api/services/${target}/import/${upload}?offset=${offset}`, {
        method: 'PUT',
        headers: { origin: ORIGIN, cookie: stack.demo.cookie, 'content-type': 'application/octet-stream' },
        body: part,
      })
      assert.equal(sent.status, 200, await sent.text())
    }
    await stack.demo.expect('POST', `/api/services/${target}/import`, { upload })
    assert.equal(await sql(target, 'select nom from clients'), 'depuis-fichier')
    // Chaque import est précédé d'une sauvegarde, même celui refusé par la source.
    assert.equal((await stack.service(target)).backups.length, 3)
    await stack.remove(source)
    await stack.remove(target)
  })
})

describe('veille, sessions, nommage et suppression de compte', { concurrency: 1 }, () => {
  test('met un service inactif en veille et le réveille à la première visite', async () => {
    stack.git.commit({ Dockerfile: DOCKERFILE })
    const created = await stack.createService(gitService('dormeur'))
    await stack.waitForLive(created.id, created.deployment)
    const host = (await stack.service(created.id)).domains[0].hostname
    await waitFor('site', async () => ![0, 502, 503].includes((await stack.visit(host)).status), 40_000)
    await stack.demo.expect('PUT', `/api/services/${created.id}/sleep`, { minutes: 1 })
    // Une heure sans trafic, écrite dans la base d'essai au lieu d'attendre.
    await queryMany("UPDATE services SET last_activity = now() - interval '1 hour' WHERE id = $1", [created.id])
    await waitFor('veille', async () => (await stack.service(created.id)).state === 'en veille', 30_000)
    await waitFor('page d’attente', async () => (await stack.visit(host)).body.includes('Démarrage en cours'), 30_000)
    await waitFor('réveil', async () => ![0, 502, 503].includes((await stack.visit(host)).status), 60_000)
    await waitFor('en marche', async () => (await stack.service(created.id)).state === 'en marche', 30_000)
    await stack.remove(created.id)
  })

  test('montre les appareils connectés et en déconnecte un', async () => {
    const phone = new ApiClient()
    await phone.expect('POST', '/api/login', { email: DEMO, password: passwords[DEMO] })
    const sessions = await stack.demo.expect('GET', '/api/sessions')
    assert.equal(sessions.filter((session: any) => session.current).length, 1)
    const other = (await phone.expect('GET', '/api/sessions')).find((session: any) => session.current)
    await stack.demo.expect('DELETE', `/api/sessions/${other.id}`)
    assert.equal((await phone.request('GET', '/api/me')).status, 401)
    await stack.demo.expect('DELETE', '/api/sessions')
    assert.equal((await stack.demo.expect('GET', '/api/sessions')).length, 1)
  })

  test('renomme un projet', async () => {
    const former = (await stack.demo.expect('GET', '/api/projects')).find((p: any) => p.id === stack.projectId).name
    const rename = (name: string) => stack.demo.expect('PATCH', `/api/projects/${stack.projectId}`, { name })
    await rename('renomme')
    const names = (await stack.demo.expect('GET', '/api/projects')).map((p: any) => p.name)
    assert.ok(names.includes('renomme'))
    await rename(former)
  })

  test('relie une base à une application, une seule fois et dans le même environnement', async () => {
    const app = await stack.createService({
      kind: 'image',
      name: 'reliee',
      image: 'traefik/whoami:v1.11',
      port: 80,
      deploy: false,
    })
    const base = await stack.createService({ kind: 'database', name: 'reserve', engine: 'postgres', deploy: false })
    const link = (id: string, databaseId: string) => stack.demo.request('POST', `/api/services/${id}/link`, { databaseId })
    const first = await link(app.id, base.id)
    assert.deepEqual(first.body, { variable: 'DATABASE_URL', deployment: null })
    assert.equal((await link(app.id, base.id)).body.variable, 'DATABASE_URL')
    const { env } = await stack.service(app.id)
    assert.deepEqual(env, { DATABASE_URL: (await stack.service(base.id)).connection })
    assert.equal((await link(base.id, app.id)).status, 400)
    // Un autre compte ne relie rien ici.
    assert.equal((await stack.admin.request('POST', `/api/services/${app.id}/link`, { databaseId: base.id })).status, 404)
    await stack.remove(app.id)
    await stack.remove(base.id)
  })

  test('donne une adresse dès que la source est connue, et trouve le port écouté', async () => {
    const domains = async (id: string) => (await stack.service(id)).domains
    const later = await stack.demo.expect('POST', `/api/projects/${stack.projectId}/services`, {
      kind: 'git',
      name: 'adresse-plus-tard',
      address: true,
      deploy: false,
    })
    assert.equal((await domains(later.id)).length, 0)
    const source = { kind: 'image', image: 'traefik/whoami:v1.11', port: 3000, address: true }
    await stack.demo.expect('PATCH', `/api/services/${later.id}`, source)
    const [domain] = await domains(later.id)
    assert.match(domain.hostname, /^adresse-plus-tard-[0-9a-f]{8}\./)
    assert.equal(domain.verified, true)
    // Une adresse retirée ne revient pas à l'enregistrement suivant.
    await stack.demo.expect('DELETE', `/api/domains/${domain.id}`)
    await stack.demo.expect('PATCH', `/api/services/${later.id}`, source)
    assert.equal((await domains(later.id)).length, 0)
    const { id } = await stack.demo.expect('POST', `/api/services/${later.id}/deploy`, {})
    await stack.waitForLive(later.id, id)
    assert.equal((await stack.service(later.id)).config.port, 80)
    await stack.remove(later.id)
  })

  test('supprime un compte avec ses applications', async () => {
    // Les comptes d'essai d'exécutions précédentes partent d'abord.
    for (const account of (await stack.admin.expect('GET', '/api/admin')).users)
      if (/^(parti|invite)-.*@nkserv\.test$/.test(account.email))
        await stack.admin.expect('DELETE', `/api/admin/users/${account.id}`)
    const email = `parti-${Date.now().toString(36)}@nkserv.test`
    const planId = (await stack.admin.expect('GET', '/api/admin')).plans[0].id
    const { link } = await stack.admin.expect('POST', '/api/admin/users', { email, planId })
    const token = /jeton=([\w-]+)/.exec(link)![1]
    const user = new ApiClient()
    await user.expect('POST', '/api/auth/reset', { token, password: 'un-mot-de-passe-long' })
    await user.expect('POST', '/api/login', { email, password: 'un-mot-de-passe-long' })
    const me = await user.expect('GET', '/api/me')
    const project = await user.expect('POST', '/api/projects', { name: 'a-effacer' })
    const input = { kind: 'database', name: 'donnees', engine: 'postgres', memoryMb: 192 }
    const created = await user.expect('POST', `/api/projects/${project.id}/services`, input)
    await waitFor('base', async () => (await user.expect('GET', `/api/services/${created.id}`)).state === 'en marche', 120_000)
    const containers = () => docker('ps', '-aq', '--filter', `label=nkserv.user=${me.id}`)
    assert.notEqual(containers(), '')

    const self = await stack.admin.expect('GET', '/api/me')
    assert.equal((await stack.admin.request('DELETE', `/api/admin/users/${self.id}`)).status, 400)
    await stack.admin.expect('DELETE', `/api/admin/users/${me.id}`)
    assert.equal((await user.request('GET', '/api/me')).status, 401)
    const accounts = (await stack.admin.expect('GET', '/api/admin')).users
    assert.ok(!accounts.some((account: any) => account.id === me.id))
    assert.equal(containers(), '')
    assert.equal(docker('volume', 'ls', '-q', '--filter', `label=nkserv.user=${me.id}`), '')
  })
})

describe('mises à jour', { concurrency: 1 }, () => {
  test('détecte une version publiée et dépose la demande pour celle-là seulement', async () => {
    stack.git.commit({ Dockerfile: DOCKERFILE })
    stack.git.tag('v99.1.0')
    const request = (version: string) => stack.admin.request('POST', '/api/admin/update', { version })
    assert.equal((await stack.demo.request('GET', '/api/admin/update')).status, 403)
    const state = await stack.admin.expect('POST', '/api/admin/update/check', {})
    assert.deepEqual([state.latest, state.available, state.canApply], ['v99.1.0', true, true])
    assert.equal((await request('v99.2.0')).status, 400)
    assert.equal((await request('v99.1.0')).status, 200)
    // Deuxième ligne : le jeton du dépôt, absent ici.
    assert.equal(readFileSync(join(UPDATE_DIR, 'update-request'), 'utf8'), 'v99.1.0\n\n')
    assert.equal((await stack.admin.expect('GET', '/api/admin/update')).progress.state, 'demandée')
    assert.equal((await request('v99.1.0')).status, 400)
  })
})

describe('import dans les autres moteurs', { concurrency: 1 }, () => {
  const engines = {
    mysql: {
      image: 'mysql:8.4',
      write: (value: string) =>
        `MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot app -e "create table clients(nom text); insert into clients values ('${value}')"`,
      read: 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot app -N -e "select nom from clients"',
    },
    mariadb: {
      image: 'mariadb:11.8',
      write: (value: string) =>
        `MYSQL_PWD="$MARIADB_ROOT_PASSWORD" mariadb -uroot app -e "create table clients(nom text); insert into clients values ('${value}')"`,
      read: 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" mariadb -uroot app -N -e "select nom from clients"',
    },
    mongodb: {
      image: 'mongo:8',
      write: (value: string) =>
        `mongosh --quiet -u root -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin app --eval "db.clients.insertOne({nom:'${value}'})"`,
      read: 'mongosh --quiet -u root -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin app --eval "print(db.clients.findOne()?.nom ?? \'\')"',
    },
  }

  for (const [engine, { image, write, read }] of Object.entries(engines)) {
    // Sans l'image en local, le test attendrait le réseau : il est alors passé et le dit.
    const missing = !docker('images', '-q', image) && `image ${image} absente`
    test(`${engine} : copie depuis une adresse, puis depuis un fichier`, { skip: missing }, async () => {
      const database = async (name: string) => {
        const created = await stack.createService({ kind: 'database', name, engine, memoryMb: 512, cpu: 1 })
        await stack.waitForLive(created.id, created.deployment)
        return created.id as string
      }
      const source = await database(`${engine}-ancienne`)
      const target = await database(`${engine}-nouvelle`)
      const run = async (service: string, command: string) => {
        const input = { name: `t${Date.now().toString(36)}`, schedule: '0 3 1 1 *', command }
        const task = await stack.demo.expect('POST', `/api/services/${service}/tasks`, input)
        await stack.demo.expect('POST', `/api/tasks/${task.id}/run`, {})
        const list = (await stack.demo.expect('GET', `/api/services/${service}/tasks`)).tasks
        const done = list.find((entry: any) => entry.id === task.id)
        await stack.demo.expect('DELETE', `/api/tasks/${task.id}`)
        return done.lastOutput.trim() as string
      }
      const ping = {
        mysql: 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -h 127.0.0.1 -uroot app -N -e "select 1"',
        mariadb: 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" mariadb -h 127.0.0.1 -uroot app -N -e "select 1"',
        mongodb:
          'mongosh --quiet -u root -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --eval "db.adminCommand(\'ping\').ok"',
      }[engine]!
      for (const service of [source, target]) await waitFor('base prête', async () => (await run(service, ping)) === '1', 180_000)

      await run(source, write('depuis-adresse'))
      const { connection } = await stack.service(source)
      await stack.demo.expect('POST', `/api/services/${target}/import`, { url: connection })
      assert.equal(await run(target, read), 'depuis-adresse')

      // Le fichier : un export de la source, modifiée entre-temps pour le distinguer.
      await run(source, write('depuis-fichier').replace(/create table clients\(nom text\); /, ''))
      const dump = {
        mysql: 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqldump -uroot app | gzip',
        mariadb: 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" mariadb-dump -uroot app | gzip',
        mongodb:
          'mongodump --quiet -u root -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --db app --archive --gzip',
      }[engine]!
      const [container] = docker('ps', '-q', '--filter', `label=nkserv.service=${source}`).split('\n')
      const file = Buffer.from(docker('exec', container!, 'sh', '-c', `${dump} | base64`), 'base64')
      const upload = '00000000-0000-4000-8000-0123456789cd'
      const sent = await fetch(`${BASE_URL}/api/services/${target}/import/${upload}?offset=0`, {
        method: 'PUT',
        headers: { origin: ORIGIN, cookie: stack.demo.cookie, 'content-type': 'application/octet-stream' },
        body: file,
      })
      assert.equal(sent.status, 200, await sent.text())
      await stack.demo.expect('POST', `/api/services/${target}/import`, { upload })
      const rows = {
        mysql: 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot app -N -e "select count(*) from clients"',
        mariadb: 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" mariadb -uroot app -N -e "select count(*) from clients"',
        mongodb:
          'mongosh --quiet -u root -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin app --eval "db.clients.countDocuments()"',
      }[engine]!
      // Le fichier contient les deux lignes : la base a bien été remplacée par lui.
      assert.equal(await run(target, rows), '2')
      await stack.remove(source)
      await stack.remove(target)
    })
  }
})

describe('exploitation : conteneurs, requêtes, planifications et étiquettes', { concurrency: 1 }, () => {
  test('montre ses conteneurs, ses visites et rien de ceux des autres', async () => {
    stack.git.commit({ Dockerfile: 'FROM busybox:stable\nCMD ["httpd","-f","-p","3000","-h","/etc"]\n' })
    const input = { kind: 'git', name: 'vu', url: REPOSITORY_URL, branch: 'main', port: 3000, memoryMb: 64, cpu: 0.25 }
    const site = await stack.createService(input)
    await stack.waitForLive(site.id, site.deployment)
    const detail = await stack.demo.expect('GET', `/api/services/${site.id}`)
    const host = detail.domains[0].hostname
    await waitFor('visite', async () => (await stack.visit(host)).status < 500, 60_000)
    await stack.visit(host)

    const containers = await stack.demo.expect('GET', '/api/containers')
    const mine = containers.find((entry: any) => entry.serviceId === site.id)
    assert.equal(mine.state, 'running')
    assert.ok(mine.memoryBytes > 0)
    await waitFor(
      'requêtes',
      async () =>
        (await stack.demo.expect('GET', '/api/requests')).some(
          (entry: any) => entry.host === host && entry.serviceId === site.id,
        ),
      30_000,
    )
    const all = await stack.admin.expect('GET', '/api/containers?all=1')
    assert.ok(all.some((entry: any) => entry.serviceId === site.id && entry.owner))
    // Sans le droit d'administrateur, « all » ne change rien.
    const asked = await stack.demo.expect('GET', '/api/containers?all=1')
    assert.ok(asked.every((entry: any) => !entry.owner))
    const others = await stack.admin.expect('GET', '/api/requests')
    assert.ok(others.every((entry: any) => entry.host !== host))

    await stack.demo.expect('POST', `/api/services/${site.id}/tasks`, { name: 'menage', schedule: '0 3 * * *', command: 'true' })
    const schedules = await stack.demo.expect('GET', '/api/schedules')
    assert.ok(schedules.tasks.some((task: any) => task.serviceId === site.id && task.command === 'true'))

    const server = (await stack.admin.expect('GET', '/api/admin')).servers.find((entry: any) => entry.online)
    assert.ok((await stack.admin.expect('GET', `/api/admin/servers/${server.id}/disk`)).images > 0)
    assert.equal((await stack.demo.request('GET', `/api/admin/servers/${server.id}/disk`)).status, 403)

    await stack.demo.expect('PUT', `/api/projects/${stack.projectId}/tags`, { tags: ['essai'] })
    const project = (await stack.demo.expect('GET', '/api/projects')).find((entry: any) => entry.id === stack.projectId)
    assert.deepEqual(project.tags, ['essai'])
    await stack.remove(site.id)
  })
})

describe('environnements', { concurrency: 1 }, () => {
  test('isole les services, superpose les variables et déplace un service', async () => {
    const base = `/api/projects/${stack.projectId}`
    const staging = await stack.demo.expect('POST', `${base}/environments`, { name: 'preprod' })
    assert.equal((await stack.demo.request('POST', `${base}/environments`, { name: 'preprod' })).status, 400)
    await stack.demo.expect('PUT', `${base}/env`, { env: { A: 'projet', B: 'projet' } })
    await stack.demo.expect('PUT', `/api/environments/${staging.id}/env`, { env: { B: 'preprod' } })
    const input = { kind: 'image', name: 'qui', image: 'traefik/whoami:latest', port: 80, memoryMb: 64 }
    const production = await stack.createService(input)
    await stack.waitForLive(production.id, production.deployment)
    // Le même nom est libre dans un autre environnement.
    const copy = await stack.createService({ ...input, environmentId: staging.id })
    await stack.waitForLive(copy.id, copy.deployment)
    const inspect = (id: string, format: string) =>
      docker('inspect', '-f', format, docker('ps', '-q', '--filter', `label=nkserv.service=${id}`))
    const networks = (id: string) => inspect(id, '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}').trim()
    assert.notEqual(networks(production.id), networks(copy.id))
    assert.match(inspect(copy.id, '{{json .Config.Env}}'), /"A=projet".*/)
    assert.match(inspect(copy.id, '{{json .Config.Env}}'), /"B=preprod"/)

    assert.equal((await stack.demo.request('DELETE', `/api/environments/${staging.id}`)).status, 409)
    assert.equal(
      (await stack.demo.request('POST', `/api/services/${copy.id}/move`, { environmentId: stack.projectId })).status,
      400,
    )
    await stack.remove(production.id)
    const moved = await stack.demo.expect('POST', `/api/services/${copy.id}/move`, { environmentId: stack.projectId })
    await stack.waitForLive(copy.id, moved.deployment)
    // L'ancienne version reste quelques secondes, le temps que le proxy bascule.
    await waitFor('réseau de production', async () => networks(copy.id) === `nk-p-${stack.projectId}`)
    await stack.demo.expect('DELETE', `/api/environments/${staging.id}`)
    await stack.remove(copy.id)
    await stack.demo.expect('PUT', `${base}/env`, { env: {} })
  })
})

describe('application GitHub', { concurrency: 1 }, () => {
  let saved: any
  before(async () => {
    saved = (await queryMany("SELECT value FROM settings WHERE key = 'github_app'"))[0]
  })
  after(async () => {
    await queryMany("DELETE FROM settings WHERE key = 'github_app'")
    if (saved) await queryMany("INSERT INTO settings(key, value) VALUES ('github_app', $1)", [JSON.stringify(saved.value)])
  })

  const visit = (path: string, cookie: string) => fetch(BASE_URL + path, { redirect: 'manual', headers: { cookie } })
  const cookieOf = (response: Response) => response.headers.get('set-cookie')!.split(';')[0]!
  const stateOf = (address: string) => new URL(address).searchParams.get('state')!
  const push = (event: string, payload: object, secret = 'secret-webhook') => {
    const raw = JSON.stringify(payload)
    return fetch(`${BASE_URL}/hooks/github`, {
      method: 'POST',
      body: raw,
      headers: {
        'content-type': 'application/json',
        'x-github-event': event,
        'x-github-delivery': `essai-${Date.now()}-${Math.random()}`,
        'x-hub-signature-256': `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`,
      },
    })
  }

  test('se crée sans recopier de clé, et ne rattache que les comptes de la personne', async () => {
    assert.equal((await stack.demo.request('POST', '/api/admin/github-app/manifest', {})).status, 403)
    const asked = await fetch(`${BASE_URL}/api/admin/github-app/manifest`, {
      method: 'POST',
      headers: { cookie: stack.admin.cookie, origin: ORIGIN, 'content-type': 'application/json' },
      body: JSON.stringify({ returnTo: 'service/abc' }),
    })
    const { action } = (await asked.json()) as { action: string }
    const back = `/api/git/github/created?code=code-application&state=${stateOf(action)}`
    assert.match((await visit(back, '')).headers.get('location')!, /github=refuse/)
    // L'application créée, GitHub enchaîne sur le choix des dépôts puis rend l'écran de départ.
    const made = await visit(back, cookieOf(asked))
    const install = made.headers.get('location')!
    assert.match(install, /\/apps\/nkserv-essai\/installations\/new/)
    const next = `/api/git/github/callback?code=bon-code&installation_id=11&state=${stateOf(install)}`
    assert.match((await visit(next, cookieOf(made))).headers.get('location')!, /github=connecte#\/service\/abc$/)
    assert.equal((await stack.demo.expect('GET', '/api/git/github')).app.name, 'nkserv-essai')

    const start = await visit('/api/git/github/connect?retour=https://pirate.test', stack.demo.cookie)
    const state = stateOf(start.headers.get('location')!)
    const done = await visit(`/api/git/github/callback?code=bon-code&state=${state}`, cookieOf(start))
    assert.match(done.headers.get('location')!, /github=connecte#\/integrations\/depots$/)
    const connections = (await stack.demo.expect('GET', '/api/git/connections')).filter((entry: any) => entry.app)
    assert.deepEqual(connections.map((entry: any) => entry.login).sort(), ['mon-equipe', 'moi'].sort())
    const mine = connections.find((entry: any) => entry.login === 'moi')
    const repositories = await stack.demo.expect('GET', `/api/git/connections/${mine.id}/repositories`)
    assert.equal(repositories[0].name, 'moi/projet')
  })

  test('déploie au push avec un jeton limité au dépôt, puis oublie l’installation retirée', async () => {
    const [mine] = (await stack.demo.expect('GET', '/api/git/connections')).filter((entry: any) => entry.login === 'moi')
    const created = await stack.createService(gitService('par-application', { deploy: false }))
    await queryMany(
      "UPDATE services SET git_connection_id = $2, config = jsonb_set(config, '{url}', to_jsonb($3::text)) WHERE id = $1",
      [created.id, mine.id, `${FAKE}/moi/projet.git`],
    )
    const event = {
      ref: 'refs/heads/main',
      after: 'a'.repeat(40),
      installation: { id: 11 },
      repository: { full_name: 'moi/projet' },
    }
    assert.equal((await push('push', event, 'mauvais-secret')).status, 401)
    tokenRequests.length = 0
    assert.equal(((await (await push('push', event)).json()) as any).services, 1)
    await waitFor('jeton du dépôt', async () => tokenRequests.length > 0, 60_000)
    assert.deepEqual(tokenRequests[0].repositories, ['projet'])
    assert.deepEqual(tokenRequests[0].permissions, { contents: 'read' })

    await push('installation', { action: 'deleted', installation: { id: 11 } })
    const left = await stack.demo.expect('GET', '/api/git/connections')
    assert.equal(
      left.some((entry: any) => entry.login === 'moi'),
      false,
    )
    // La suppression attend la fin du déploiement déclenché par le push.
    await waitFor(
      'suppression',
      async () => (await stack.demo.request('DELETE', `/api/services/${created.id}`)).status === 200,
      90_000,
    )
  })
})
