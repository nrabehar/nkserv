import './env.ts'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { checkRdb } from '../../cli/dokploy/copy.ts'
import {
  closestVersion,
  convertApplication,
  convertCompose,
  convertDatabase,
  repository,
  resolveEnv,
  rewriteEnv,
  slug,
  unique,
  words,
} from '../../cli/dokploy/convert.ts'

const { parseCompose } = await import('../../src/platform/modules/services/compose.parser.ts')
const { parseServiceInput } = await import('../../src/platform/modules/services/service.input.ts')

test('les noms deviennent acceptables et restent distincts', () => {
  assert.equal(slug('Élan  Site_Web!'), 'elan-site-web')
  assert.equal(slug('***'), 'sans-nom')
  const taken = new Set<string>()
  const long = 'a'.repeat(32)
  assert.deepEqual([unique('api', taken), unique('api', taken), unique(long, taken)], ['api', 'api-2', long])
  assert.equal(unique(long, taken), `${'a'.repeat(30)}-2`)
})

test('les commandes se découpent comme dans un shell', () => {
  assert.deepEqual(words(`sh -c "echo \\"a b\\" && x" 'c d' e"f g"h`), ['sh', '-c', 'echo "a b" && x', 'c d', 'ef gh'])
  assert.deepEqual(words('node  server.js'), ['node', 'server.js'])
  assert.deepEqual(words(`a "" b`), ['a', '', 'b'])
})

test('les variables de projet et d’environnement sont remplacées', () => {
  const notes: string[] = []
  const env = resolveEnv(
    {
      env: 'A=${{project.X}}-${{environment.Y}}\nB="deux mots # non"\nC=${{B}}!\nD=${{project.absent}}\nE=${{vault.s}}',
      environment: { env: 'Y=y', project: { env: 'X=x' } },
    },
    notes,
  )
  assert.deepEqual(env, { A: 'x-y', B: 'deux mots # non', C: 'deux mots # non!', D: '', E: '' })
  assert.equal(notes.length, 2)
})

test('une image devient un service accepté par la plateforme', () => {
  const plan = convertApplication({
    applicationId: 'x',
    name: 'Mon API',
    appName: 'mon-api-abc123',
    sourceType: 'docker',
    dockerImage: 'ghcr.io/moi/api:1',
    memoryLimit: '268435456',
    cpuLimit: '1500000000',
    mounts: [
      { type: 'volume', volumeName: 'mon-api-abc123-fichiers', mountPath: '/data' },
      { type: 'file', mountPath: '/app/conf.json' },
      { type: 'volume', volumeName: 'z', mountPath: '/etc/z' },
    ],
    domains: [
      { host: 'api.exemple.org', port: 8080, https: true, path: '/' },
      { host: 'x.traefik.me', port: 8080 },
      { host: 'coupe.exemple.org', enabled: false },
    ],
  })
  const input = parseServiceInput(plan.kind, plan.body)
  assert.equal(input.memoryMb, 256)
  assert.equal(input.cpu, 1.5)
  assert.equal(input.config.port, 8080)
  assert.deepEqual(input.volumes, [{ name: 'fichiers', path: '/data', sizeMb: 1024 }])
  assert.deepEqual(plan.data, [{ volume: 'fichiers', source: { type: 'volume', from: 'mon-api-abc123-fichiers' } }])
  assert.deepEqual(
    plan.domains.map((domain) => domain.hostname ?? 'généré'),
    ['api.exemple.org', 'généré'],
  )
  assert.equal(plan.notes.filter((note) => note.includes('non repris')).length, 1)
})

test('chaque forge donne une adresse https', () => {
  const url = (service: object) => repository(service).url
  assert.equal(url({ sourceType: 'github', owner: 'a', repository: 'b' }), 'https://github.com/a/b.git')
  assert.equal(url({ sourceType: 'git', customGitUrl: 'git@github.com:a/b.git' }), 'https://github.com/a/b.git')
  assert.equal(url({ sourceType: 'git', customGitUrl: 'ssh://git@git.org:2222/a/b.git' }), 'https://git.org/a/b.git')
  assert.equal(
    url({ sourceType: 'gitlab', gitlabPathNamespace: 'g/s/p', gitlab: { gitlabUrl: 'https://git.moi.org/' } }),
    'https://git.moi.org/g/s/p.git',
  )
  assert.equal(url({ sourceType: 'github' }), undefined)
  const git = convertApplication({
    name: 'g',
    appName: 'g',
    sourceType: 'github',
    owner: 'a',
    repository: 'b',
    buildPath: '/api',
    buildType: 'nixpacks',
  })
  const { config } = parseServiceInput('git', git.body)
  assert.deepEqual([config.root, config.mode, config.branch], ['api', 'auto', 'main'])
  assert.match(convertApplication({ name: 'g', appName: 'g', sourceType: 'drop' }).blocked!, /sans dépôt/)
})

test('les adresses des bases sont réécrites dans les variables', () => {
  const target = (type: 'postgres' | 'mongo', host: string, connection: string) => ({
    host,
    name: new URL(connection).hostname,
    connection,
    database: convertDatabase(type, {
      name: 'b',
      appName: host,
      databaseName: 'boutique',
      databaseUser: 'moi',
      databasePassword: 'vieux',
    }).database,
  })
  const targets = [
    target('postgres', 'base-x1', 'postgres://postgres:neuf@base:5432/app'),
    target('mongo', 'mongo-x2', 'mongodb://root:cle@docs:27017/app?authSource=admin'),
    { host: 'api-x3', name: 'api' },
  ]
  const { env, changed } = rewriteEnv(
    {
      URL: 'postgresql+asyncpg://moi:vieux@base-x1:5432/boutique?sslmode=disable',
      JDBC: 'jdbc:postgresql://base-x1:5432/boutique',
      AUTRE: 'postgres://moi:vieux@base-x1/autre',
      MONGO: 'mongodb://moi:vieux@mongo-x2:27017/journal',
      MONGO_NU: 'mongodb://moi:vieux@mongo-x2:27017',
      DB_HOST: 'base-x1',
      DB_USER: 'moi',
      DB_PASSWORD: 'vieux',
      DB_NAME: 'boutique',
      TITRE: 'boutique',
      API: 'http://api-x3:3000/v1',
      INTACT: 'moi',
    },
    targets,
  )
  assert.deepEqual(env, {
    URL: 'postgresql+asyncpg://postgres:neuf@base:5432/app?sslmode=disable',
    JDBC: 'jdbc:postgresql://base:5432/app',
    AUTRE: 'postgres://postgres:neuf@base:5432/autre',
    MONGO: 'mongodb://root:cle@docs:27017/journal?authSource=admin',
    MONGO_NU: 'mongodb://root:cle@docs:27017/?authSource=admin',
    DB_HOST: 'base',
    DB_USER: 'postgres',
    DB_PASSWORD: 'neuf',
    DB_NAME: 'app',
    TITRE: 'boutique',
    API: 'http://api:3000/v1',
    INTACT: 'moi',
  })
  assert.ok(!changed.includes('TITRE') && changed.includes('URL'))
})

test('un fichier Compose de Dokploy passe le contrôle de la plateforme', () => {
  const plan = convertCompose({
    composeId: 'c',
    name: 'Pile',
    appName: 'pile-9',
    sourceType: 'raw',
    env: 'MDP=secret\nTAG=1.29',
    composeFile: `
services:
  web:
    image: nginx:\${TAG}
    container_name: web
    networks: [dokploy-network]
    labels: [traefik.enable=true]
    environment: ["MDP", "PORT=\${PORT:-80}"]
    command: sh -c "nginx -g 'daemon off;'"
    ports: ["8080:80"]
    volumes: ["../files/site:/usr/share/nginx/html:ro", "cache:/cache"]
    healthcheck: { test: [CMD-SHELL, 'test "$$HOME"'] }
    security_opt: ["no-new-privileges:true"]
    configs: [{ source: page, target: /page }]
  base:
    image: postgres:18
    env_file: .env
    volumes: ["donnees:/var/lib/postgresql"]
volumes:
  cache: {}
  donnees: { name: vieux-volume }
networks:
  dokploy-network: { external: true }
configs:
  page: { content: "prix 5$$" }
`,
  })
  assert.equal(plan.blocked, undefined)
  const [web, base] = parseCompose(plan.body.compose, { cpu: 0.25, memoryMb: 128 }).toSorted((a, b) =>
    b.name.localeCompare(a.name),
  )
  assert.equal(web!.image, 'nginx:1.29')
  assert.deepEqual(web!.env, { MDP: 'secret', PORT: '80' })
  assert.deepEqual(web!.command, ['sh', '-c', "nginx -g 'daemon off;'"])
  assert.deepEqual(web!.healthcheck!.test, ['CMD-SHELL', 'test "$HOME"'])
  assert.deepEqual(web!.files, [{ path: '/page', content: 'prix 5$' }])
  assert.deepEqual(base!.env, { MDP: 'secret', TAG: '1.29' })
  assert.deepEqual(
    plan.data.map(({ source }) => source.from),
    ['/etc/dokploy/compose/pile-9/files/site', 'pile-9_cache', 'vieux-volume'],
  )
})

test('un fichier Compose dangereux ou absent n’est pas repris', () => {
  const compose = (extra: object) => convertCompose({ name: 'c', appName: 'c', sourceType: 'raw', ...extra })
  const socket = 'services:\n  a:\n    image: x\n    volumes: ["/var/run/docker.sock:/var/run/docker.sock"]\n'
  assert.match(compose({ composeFile: socket }).blocked!, /Docker/)
  assert.match(compose({ composeFile: '' }).blocked!, /vide/)
  assert.match(compose({ sourceType: 'github' }).blocked!, /dépôt/)
  const followed = compose({
    sourceType: 'github',
    owner: 'equipe',
    repository: 'pile',
    branch: 'main',
    composePath: './deploy/compose.yml',
    env: 'TAG=1',
  })
  assert.equal(followed.blocked, undefined)
  assert.deepEqual(followed.body, {
    url: 'https://github.com/equipe/pile.git',
    branch: 'main',
    composePath: 'deploy/compose.yml',
    env: { TAG: '1' },
  })
})

test('les fichiers saisis dans Dokploy suivent leur service', () => {
  const app = convertApplication({
    applicationId: 'a',
    name: 'Site',
    appName: 'site-1',
    sourceType: 'docker',
    dockerImage: 'nginx:1.29',
    mounts: [{ type: 'file', mountPath: '/etc/nginx/conf.d/default.conf', content: 'server {}' }],
    security: [{ username: 'moi', password: 'un-mot-de-passe' }],
  })
  assert.deepEqual(app.files, [{ path: '/etc/nginx/conf.d/default.conf', content: 'server {}' }])
  assert.deepEqual(app.protection, { user: 'moi', password: 'un-mot-de-passe' })
  const pile = convertCompose({
    composeId: 'c',
    name: 'Pile',
    appName: 'pile-9',
    sourceType: 'raw',
    mounts: [
      { type: 'file', filePath: 'nginx.conf', content: 'A' },
      { type: 'file', filePath: '/regles/un.yml', content: 'B' },
    ],
    composeFile: `
services:
  web:
    image: nginx
    volumes: ["../files/nginx.conf:/etc/nginx/nginx.conf:ro", "../files/regles:/etc/regles", "../files/site:/site"]
`,
  })
  assert.deepEqual(pile.files, [
    { path: '/etc/nginx/nginx.conf', content: 'A', unit: 'web' },
    { path: '/etc/regles/un.yml', content: 'B', unit: 'web' },
  ])
  assert.deepEqual(
    pile.data.map(({ source }) => source.from),
    ['/etc/dokploy/compose/pile-9/files/site'],
  )
})

test('une base garde sa version, ou prend la suivante', () => {
  assert.equal(closestVersion('postgres', 'postgres:16-alpine'), '16')
  assert.equal(closestVersion('postgres', 'postgres:17.2'), '17')
  assert.equal(closestVersion('postgres', 'postgres:13'), '15')
  assert.equal(closestVersion('mysql', 'mysql:8'), '8.4')
  assert.equal(closestVersion('mariadb', 'mariadb:10.6'), '10.11')
  assert.equal(closestVersion('mongodb', 'mongo:latest'), '8')
})

test('un export Redis perd le marqueur de fin, et un refus est reconnu', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'nkserv-rdb-'))
  const path = join(folder, 'x.rdb')
  const rdb = Buffer.concat([Buffer.from('REDIS0012'), Buffer.alloc(60, 200)])
  try {
    for (const end of ['', '0123456789abcdef0123456789abcdef01234567']) {
      writeFileSync(path, Buffer.concat([rdb, Buffer.from(end)]))
      await checkRdb(path)
      assert.deepEqual(readFileSync(path), rdb)
    }
    writeFileSync(path, 'NOAUTH Authentication required.')
    await assert.rejects(checkRdb(path), /refusé/)
  } finally {
    rmSync(folder, { recursive: true })
  }
})
