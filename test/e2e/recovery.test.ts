// Pannes réelles : la plateforme ou l'agent est tué en plein travail, puis relancé.
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { docker } from './support/environment.ts'
import { REPOSITORY_URL } from './support/git-server.ts'
import { Stack } from './support/stack.ts'
import { waitFor } from './support/wait.ts'

const stack = new Stack()
const lines = (text: string) => text.split('\n').filter(Boolean)
const all = (serviceId: string) => lines(docker('ps', '-aq', '--filter', `label=nkserv.service=${serviceId}`))
const deployments = (serviceId: string) =>
  lines(docker('ps', '--filter', `label=nkserv.service=${serviceId}`, '--format', '{{.Label "nkserv.deployment"}}'))

before(() => stack.start(), { timeout: 150_000 })
after(() => stack.stop())

describe('reprise après une panne', { concurrency: 1 }, () => {
  test('plateforme tuée pendant la bascule d’une base : une seule version écrit dans le volume', async () => {
    const { id, deployment } = await stack.createService({
      kind: 'database',
      engine: 'postgres',
      name: 'reprise',
      memoryMb: 256,
      cpu: 0.5,
      volumeSizeMb: 512,
    })
    await stack.waitForLive(id, deployment)
    const sql = (query: string) => docker('exec', all(id)[0]!, 'psql', '-U', 'postgres', '-d', 'app', '-Atc', query)
    await waitFor('postgres', async () => sql('SELECT 1') === '1')
    await sleep(3000)
    await waitFor('table', async () => sql('CREATE TABLE IF NOT EXISTS t AS SELECT 42 AS x').length > 0)
    const [original] = all(id)
    const next = await stack.deploy(id)
    // L'ancienne version vient d'être arrêtée ou remplacée : c'est le pire moment.
    await waitFor('bascule', async () => !lines(docker('ps', '-q', '--no-trunc')).some((c) => c.startsWith(original!)))
    await stack.crash('platform')
    await sleep(3000)
    await stack.launch('platform')
    await stack.waitForAgent()

    let most = 0
    const result = await waitFor(
      'reprise',
      async () => {
        most = Math.max(most, deployments(id).length)
        const { deployments: known, currentDeployment } = await stack.service(id)
        const settled = known.every((d: any) => ['live', 'replaced', 'failed', 'canceled'].includes(d.status))
        const running = deployments(id)
        return settled && running.length === 1 && running[0] === currentDeployment && { known, currentDeployment }
      },
      120_000,
    )
    assert.equal(most, 1, 'jamais deux versions sur le même volume')
    console.log('# déploiement interrompu :', result.known.find((d: any) => d.id === next)?.status)
    await waitFor('données gardées', async () => sql('SELECT x FROM t') === '42')
    await stack.remove(id)
  })

  test('plateforme tuée pendant une construction : le déploiement aboutit ou échoue, sans rester bloqué', async () => {
    stack.git.commit({ Dockerfile: 'FROM busybox:stable\nRUN sleep 8\nCMD ["httpd","-f","-p","3000","-h","/etc"]\n' })
    const { id, deployment } = await stack.createService({
      kind: 'git',
      name: 'construction',
      url: REPOSITORY_URL,
      branch: 'main',
      port: 3000,
      memoryMb: 64,
      cpu: 0.25,
    })
    await waitFor('construction', async () => (await stack.deploymentLog(deployment)).includes('Construction'))
    await stack.crash('platform')
    await stack.launch('platform')
    await stack.waitForAgent()
    const end = await stack.waitForEnd(id, deployment, 120_000)
    console.log('# construction interrompue :', end.status, end.error ?? '')
    if (end.status !== 'live') await stack.waitForLive(id, await stack.deploy(id))
    await waitFor('une seule version', async () => all(id).length === 1)
    await waitFor('build supprimé', async () => docker('ps', '-aq', '--filter', `label=nkserv.build=${deployment}`) === '')
    await stack.remove(id)
  })

  test('agent et plateforme tués : les sites continuent et la reconnexion est acceptée', async () => {
    const { id, deployment } = await stack.createService({
      kind: 'image',
      name: 'agent',
      image: 'traefik/whoami:latest',
      port: 80,
    })
    await stack.waitForLive(id, deployment)
    const host = (await stack.service(id)).domains[0].hostname
    await waitFor('site', async () => (await stack.visit(host)).status === 200)
    // La plateforme est éteinte aussi : le proxy doit garder ses routes sans elle.
    await stack.crash('platform')
    await stack.crash('agent')
    await stack.launch('agent')
    for (const end = Date.now() + 8000; Date.now() < end; await sleep(100))
      assert.equal((await stack.visit(host)).status, 200, 'site coupé par le redémarrage de l’agent')
    await stack.launch('platform')
    await stack.waitForAgent()
    await stack.waitForLive(id, await stack.deploy(id))
    await stack.remove(id)
  })

  test('conteneur et image effacés par un nettoyage de Docker : le service est reconstruit tout seul', async () => {
    stack.git.commit({ Dockerfile: 'FROM busybox:stable\nCMD ["httpd","-f","-p","3000","-h","/etc"]\n' })
    const { id, deployment } = await stack.createService({
      kind: 'git',
      name: 'efface',
      url: REPOSITORY_URL,
      branch: 'main',
      port: 3000,
      memoryMb: 64,
      cpu: 0.25,
    })
    await stack.waitForLive(id, deployment)
    const host = (await stack.service(id)).domains[0].hostname
    await waitFor('site', async () => (await stack.visit(host, '/hostname')).status === 200)
    const images = () => lines(docker('images', '-q', '--filter', `reference=nkserv/${id}`))
    docker('rm', '-f', ...all(id))
    docker('rmi', '-f', ...images())
    await waitFor('reconstruit', async () => (await stack.service(id)).currentDeployment !== deployment, 180_000)
    await waitFor('site revenu', async () => (await stack.visit(host, '/hostname')).status === 200, 60_000)
    await stack.remove(id)
  })
})
