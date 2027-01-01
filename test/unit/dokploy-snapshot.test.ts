import assert from 'node:assert/strict'
import { createCipheriv, createHmac } from 'node:crypto'
import { test } from 'node:test'
import bcrypt from 'bcryptjs'
import { hashPassword, isForeignHash, verifyPassword } from '../../src/platform/modules/auth/password.ts'
import {
  cronHours,
  currentError,
  projectPeople,
  readAccounts,
  readProjects,
  shouldRun,
  type Tables,
} from '../../src/platform/modules/dokploy/snapshot.ts'

process.env.NKSERV_AGENT_TOKEN = 'essai'
const { decryptDokploy, memoryMb } = await import('../../src/agent/runtime/dokploy.ts')

const EMPTY =
  'user account organization member project environment application compose postgres mysql mariadb mongo redis libsql mount domain redirect security port schedule backup volume_backup destination registry github gitlab gitea server'.split(
    ' ',
  )
const tables = (rows: Tables): Tables => ({ ...Object.fromEntries(EMPTY.map((name) => [name, []])), ...rows })

const people: Tables = {
  organization: [{ id: 'org', owner_id: 'patron' }],
  member: [
    { organization_id: 'org', user_id: 'patron', role: 'owner', accesedProjects: [] },
    { organization_id: 'org', user_id: 'awa', role: 'member', accesedProjects: ['p2'] },
  ],
  user: [
    { id: 'patron', email: 'Patron@Example.com' },
    { id: 'awa', email: 'awa@example.com', banned: true },
  ],
  account: [{ user_id: 'patron', password: '$2b$10$abcdefghijklmnopqrstuv' }],
}

test('un projet confié à une seule personne lui revient, le propriétaire y garde accès', () => {
  const data = tables(people)
  assert.deepEqual(projectPeople(data, { projectId: 'p2', organizationId: 'org' }), { owner: 'awa', members: ['patron'] })
  assert.deepEqual(projectPeople(data, { projectId: 'p1', organizationId: 'org' }), { owner: 'patron', members: [] })
})

test('les comptes gardent leur mot de passe, ou sont signalés sans', () => {
  const [patron, awa] = readAccounts(tables(people))
  assert.equal(patron!.email, 'patron@example.com')
  assert.ok(patron!.hash && patron!.manager)
  assert.equal(awa!.hash, undefined)
  assert.ok(awa!.banned)
})

test('une base particulière garde son image, et ses fichiers sont copiés à l’arrêt', () => {
  const base = { environmentId: 'e', databaseName: 'x', databaseUser: 'u', databasePassword: 'p' }
  const [project] = readProjects(
    tables({
      ...people,
      project: [{ projectId: 'p1', name: 'Géo', organizationId: 'org' }],
      environment: [{ environmentId: 'e', projectId: 'p1', name: 'production', isDefault: true }],
      postgres: [
        { ...base, postgresId: 'a', name: 'geo', appName: 'geo-1', dockerImage: 'postgis/postgis:16-3.4' },
        { ...base, postgresId: 'b', name: 'base', appName: 'base-1', dockerImage: 'postgres:16' },
      ],
      mount: [{ postgresId: 'a', type: 'volume', volumeName: 'geo-data', mountPath: '/var/lib/postgresql/data' }],
    }),
    { 'geo-1': { running: 1, memoryMb: 300, units: {} } },
  )
  const [geo, normal] = project!.environments[0]!.services
  assert.equal(geo!.kind, 'image')
  assert.ok(geo!.cold && geo!.running)
  assert.equal(geo!.body.env.POSTGRES_USER, 'u')
  assert.equal(geo!.body.memoryMb, 512, 'une marge au-dessus de ce qu’elle occupe')
  assert.equal(normal!.kind, 'database')
  assert.equal(normal!.running, false)
})

test('cadence d’une sauvegarde', () => {
  assert.deepEqual(
    ['0 3 * * *', '0 */6 * * *', '0 0 * * 0', '*/5 * * * *', '0 0 1 * *', '0 2,14 * * *'].map(cronHours),
    [24, 6, 168, 1, 720, 12],
  )
})

test('variables chiffrées par Dokploy, avec la bonne clé seulement', () => {
  const key = (secret: string) => createHmac('sha256', secret).update('dokploy:db-encryption:v1').digest()
  const cipher = createCipheriv('aes-256-gcm', key('a'), Buffer.alloc(12, 7))
  const body = Buffer.concat([cipher.update('CLE=été'), cipher.final()])
  const value = `enc:v1:${Buffer.concat([Buffer.alloc(12, 7), cipher.getAuthTag(), body]).toString('base64')}`
  assert.equal(decryptDokploy(value, [key('b'), key('a')]), 'CLE=été')
  assert.throws(() => decryptDokploy(value, [key('b')]), /introuvable/)
})

test('mémoire lue dans docker stats', () => {
  assert.equal(memoryMb('12.5MiB / 1GiB'), 12.5)
  assert.equal(memoryMb('1.5GiB / 4GiB'), 1536)
  assert.equal(memoryMb('--'), 0)
})

test('un mot de passe venu de Dokploy est accepté, puis à renouveler', async () => {
  const hash = await bcrypt.hash('Motdepasse-1234', 4)
  assert.ok(isForeignHash(hash))
  assert.ok(await verifyPassword('Motdepasse-1234', hash))
  assert.equal(await verifyPassword('autre', hash), false)
  assert.equal(isForeignHash(await hashPassword('Motdepasse-1234')), false)
})

test('un service tombé dans Dokploy repart ici, un service arrêté exprès reste arrêté', () => {
  assert.equal(shouldRun({ running: true }, false), true)
  assert.equal(shouldRun({ running: false, idle: false }, true), true)
  assert.equal(shouldRun({ running: false, idle: true }, true), false)
  assert.equal(shouldRun({ running: false, idle: false }, false), false)
})

test('la page de reprise montre l’état du moment, pas celui de la bascule', () => {
  assert.equal(currentError('ne démarre pas', 'en marche'), undefined)
  assert.equal(currentError(undefined, 'redémarre en boucle'), 'redémarre en boucle')
  // Pendant un déploiement ou une coupure de l'agent, rien n'est encore sûr.
  for (const now of ['déploiement', 'serveur injoignable', 'inconnu', 'arrêté']) {
    assert.equal(currentError('ne démarre pas', now), 'ne démarre pas')
    assert.equal(currentError(undefined, now), undefined)
  }
})
