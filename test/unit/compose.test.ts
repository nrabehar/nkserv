import assert from 'node:assert/strict'
import { test } from 'node:test'
import './env.ts'
const { frontUnit, parseCompose, readCompose } = await import('../../src/platform/modules/services/compose.parser.ts')
const { mountedFiles } = await import('../../src/platform/modules/services/compose.repository.ts')
const p = (s: string) => parseCompose(s, { cpu: 0.25, memoryMb: 128 })
const svc = (extra: string) => `services:\n  web:\n    image: nginx\n    ${extra}\n`

test('convertit un fichier normal', () => {
  const u = p(
    'services:\n  web:\n    image: nginx:1.29\n    ports: ["8080:80"]\n    depends_on: [db]\n    environment: { A: 1 }\n  db:\n    image: postgres:18\n    environment: ["B=x=y"]\n    volumes: ["d:/var/lib/postgresql"]\n    deploy: { resources: { limits: { cpus: "0.5", memory: 512M } } }\nvolumes:\n  d:\n',
  )
  assert.deepEqual(
    u.map((x) => x.name),
    ['db', 'web'],
  )
  assert.deepEqual([u[0]!.cpu, u[0]!.memoryMb, u[0]!.env.B, u[1]!.port, u[1]!.env.A], [0.5, 512, 'x=y', 80, '1'])
})
const refused: Record<string, string> = {
  privileged: svc('privileged: true'),
  'socket docker': svc('volumes: ["/var/run/docker.sock:/s"]'),
  'dossier relatif': svc('volumes: ["./x:/s"]'),
  'volume non déclaré': svc('volumes: ["x:/s"]'),
  'volume long': svc('volumes: [{type: bind, source: /, target: /h}]'),
  'réseau hôte': svc('network_mode: host'),
  pid: svc('pid: host'),
  capacités: svc('cap_add: [SYS_ADMIN]'),
  'capacité retirée par la plateforme': svc('cap_drop: [ALL]\n    cap_add: [CHOWN, NET_RAW]'),
  'sécurité mêlée': svc('security_opt: ["no-new-privileges:true", "apparmor=unconfined"]'),
  'privilèges relâchés': svc('security_opt: ["no-new-privileges:false"]'),
  'tmpfs sur /proc': svc('tmpfs: [/proc]'),
  périphériques: svc('devices: ["/dev/sda"]'),
  sécurité: svc('security_opt: ["seccomp=unconfined"]'),
  cgroup: svc('cgroup_parent: /'),
  'build hors du dépôt': svc('build: ../ailleurs'),
  'build depuis une adresse': svc('build: https://exemple.org/depot.git'),
  'build avec un secret': svc('build: { context: ., secrets: [a] }'),
  env_file: svc('env_file: /etc/passwd'),
  extends: svc('extends: { file: /x, service: y }'),
  provider: svc('provider: { type: x }'),
  api: svc('use_api_socket: true'),
  'espace de processus': svc('userns_mode: host'),
  hook: svc('post_start: [{command: x, privileged: true}]'),
  'plage de ports': svc('ports: ["80-90:80-90"]'),
  'port udp': svc('ports: ["53:53/udp"]'),
  'image interne': 'services:\n  web:\n    image: nkserv/abc:1\n',
  include: 'include: [/x]\n' + svc(''),
  secrets: 'secrets: { a: { file: /etc/shadow } }\n' + svc('secrets: [a]'),
  'pilote de volume': svc('volumes: ["d:/s"]') + 'volumes:\n  d:\n    driver_opts: { type: none, o: bind, device: / }\n',
  'volume externe': svc('volumes: ["d:/s"]') + 'volumes:\n  d: { external: true }\n',
  variable: svc('command: ["${HOME}"]'),
  'clé dupliquée': svc('image: x'),
  prototype: svc('volumes: ["constructor:/s"]') + 'volumes: {}\n',
  alias: 'x: &a { image: nginx }\nservices:\n  web: *a\n',
  cycle: 'services:\n  a: { image: x, depends_on: [b] }\n  b: { image: x, depends_on: [a] }\n',
  '/etc': svc('volumes: ["d:/etc"]') + 'volumes:\n  d:\n',
}
for (const [n, y] of Object.entries(refused))
  test(`refuse : ${n}`, () =>
    assert.throws(
      () => p(y),
      (e: any) => e.status === 400,
    ))

test('build : dossier et Dockerfile à l’intérieur du dépôt, sans image', () => {
  const units = parseCompose(
    'services:\n  a:\n    build: ./api/\n  b:\n    build: { context: web, dockerfile: Dockerfile.prod }\n  c:\n    image: redis\n',
    { cpu: 1, memoryMb: 64 },
  )
  assert.deepEqual(
    units.map((unit) => [unit.image, unit.build]),
    [
      ['', { context: 'api', dockerfile: 'Dockerfile', target: undefined, args: {} }],
      ['', { context: 'web', dockerfile: 'Dockerfile.prod', target: undefined, args: {} }],
      ['redis', undefined],
    ],
  )
})

test('un fichier courant passe : variables, ancres, réseaux, noms et commandes entre guillemets', () => {
  const { units, ignored } = readCompose(
    `
x-commun: &commun
  restart: always
  logging: { driver: json-file }
services:
  web:
    <<: *commun
    image: nginx:\${TAG:-1.29}
    container_name: web
    env_file: .env
    environment: ["MODE=\${MODE}", "SEUL", "PRIX=5$$"]
    command: sh -c "exec nginx -g 'daemon off;'"
    networks: [interne]
    volumes: ["pg_data:/data:ro", "/anonyme", { type: volume, source: pg_data, target: /copie }]
    healthcheck: { test: [CMD, "true"] }
volumes:
  pg_data: { driver: local }
networks:
  interne:
`,
    { cpu: 0.25, memoryMb: 128, variables: { MODE: 'prod' } },
  )
  const [web] = units
  assert.equal(web!.image, 'nginx:1.29')
  assert.deepEqual(web!.env, { MODE: 'prod', PRIX: '5$' })
  assert.deepEqual(web!.command, ['sh', '-c', "exec nginx -g 'daemon off;'"])
  assert.deepEqual(web!.volumes, [
    { name: 'pg-data', path: '/data' },
    { name: 'pg-data', path: '/copie' },
  ])
  for (const name of ['container_name', 'networks', 'env_file', 'volumes anonymes']) assert.ok(ignored.includes(name), name)
})

test('une variable ne peut pas ajouter une option interdite', () => {
  const read = (value: string) =>
    parseCompose(svc('volumes: ["${SOURCE}:/x"]'), { cpu: 1, memoryMb: 64, variables: { SOURCE: value } })
  assert.throws(() => read('/var/run/docker.sock'), /refusé/)
  assert.throws(() => read('/'), /refusé/)
  assert.throws(() => p(svc('image: nginx:${ABSENTE}').replace('    image: nginx\n', '')), /ABSENTE/)
})

test('des alias imbriqués ne remplissent pas la mémoire', () => {
  const lines = ['a0: &a0 [x, x, x, x, x, x, x, x, x, x]']
  for (let i = 1; i < 9; i++)
    lines.push(
      `a${i}: &a${i} [${Array(10)
        .fill(`*a${i - 1}`)
        .join(', ')}]`,
    )
  assert.throws(() => p(lines.join('\n')), /alias/)
})

test('les fichiers montés depuis le dépôt vont à leur conteneur, sans sortir du dépôt', () => {
  const read = (volume: string) =>
    parseCompose(
      `services:\n  web:\n    image: nginx\n    volumes: ["${volume}"]\n    secrets: [cle]\nsecrets:\n  cle: { file: ./cle.txt }\n`,
      { cpu: 1, memoryMb: 64, repository: true },
    )
  const files = [
    { path: 'deploy/cle.txt', content: 'S' },
    { path: 'conf/a.conf', content: 'A' },
    { path: 'conf/b/c.conf', content: 'C' },
  ]
  assert.deepEqual(mountedFiles('deploy/compose.yml', read('../conf:/etc/nginx/conf.d/'), files), [
    { path: '/etc/nginx/conf.d/a.conf', content: 'A', unit: 'web' },
    { path: '/etc/nginx/conf.d/b/c.conf', content: 'C', unit: 'web' },
    { path: '/run/secrets/cle', content: 'S', unit: 'web' },
  ])
  assert.throws(() => mountedFiles('deploy/compose.yml', read('../../x:/x'), files), /sort du dépôt/)
  assert.throws(() => mountedFiles('deploy/compose.yml', read('./absent:/x'), files), /absent/)
})

test('les visiteurs vont au port publié, pas à la base qui expose le sien', () => {
  const units = p(
    'services:\n  web: { image: nginx, ports: ["80:80"], depends_on: [db] }\n  db: { image: postgres, expose: [5432] }\n  admin: { image: x, ports: ["8081:8081"] }\n',
  )
  assert.equal(units[0]!.name, 'db')
  assert.equal(frontUnit(units)?.name, 'web')
  assert.equal(frontUnit(p('services:\n  a: { image: x, expose: [3000] }\n'))?.name, 'a')
  assert.deepEqual(
    p('services:\n  a: { image: x, environment: { VIDE: , B: 1 } }\n')[0]!.env,
    { B: '1' },
    '« NOM: » vient du service',
  )
  const base = 'services:\n  base: { image: postgres, ports: ["5432:5432"] }\n'
  assert.equal(frontUnit(p(base)), undefined, 'une base publiée n’est pas un site')
  assert.equal(frontUnit(p(`${base}  app: { image: x, expose: [3000] }\n`))?.name, 'app')
})

test('un fichier durci garde ses restrictions, ses attentes et ses tâches uniques', () => {
  const text = `
x-durci: &durci
  security_opt: ["no-new-privileges:true"]
  cap_drop: [ALL]
services:
  api:
    <<: *durci
    build: { context: ../api, target: production }
    read_only: true
    tmpfs: [/tmp, "/etc/nginx/conf.d:uid=101,gid=101"]
    depends_on:
      migrate: { condition: service_completed_successfully }
      base: { condition: service_healthy }
    deploy: { resources: { limits: { memory: 384M, pids: 200 } } }
  migrate:
    <<: *durci
    image: outil
    restart: 'no'
    depends_on: { base: { condition: service_healthy } }
  base:
    <<: *durci
    image: postgres:18-alpine
    cap_add: [CHOWN, CAP_SETUID]
    shm_size: 256m
    configs: [{ source: role, target: /docker-entrypoint-initdb.d/10-role.sql }]
    healthcheck: { test: [CMD-SHELL, 'pg_isready -U "$$POSTGRES_USER"'], interval: 1m30s, timeout: 5s, retries: 5 }
configs:
  role: { content: "SELECT 1;" }
`
  const units = parseCompose(text, { cpu: 0.25, memoryMb: 128, repository: true })
  assert.deepEqual(
    units.map((unit) => unit.name),
    ['base', 'migrate', 'api'],
  )
  const [base, migrate, api] = units
  assert.deepEqual([base!.capDrop, base!.capAdd, base!.shmMb, base!.once], [['ALL'], ['CHOWN', 'SETUID'], 256, undefined])
  assert.deepEqual(base!.files, [{ path: '/docker-entrypoint-initdb.d/10-role.sql', content: 'SELECT 1;' }])
  assert.deepEqual(base!.healthcheck, {
    test: ['CMD-SHELL', 'pg_isready -U "$POSTGRES_USER"'],
    intervalSec: 90,
    timeoutSec: 5,
    retries: 5,
    startSec: 0,
  })
  assert.deepEqual([migrate!.once, migrate!.memoryMb, migrate!.waitFor], [true, 512, [{ unit: 'base', until: 'healthy' }]])
  assert.deepEqual([api!.readOnly, api!.pids, api!.build!.context], [true, 200, '../api'])
  assert.deepEqual(api!.tmpfs, [
    { path: '/tmp', options: [] },
    { path: '/etc/nginx/conf.d', options: ['uid=101', 'gid=101'] },
  ])
  assert.deepEqual(api!.waitFor, [
    { unit: 'migrate', until: 'done' },
    { unit: 'base', until: 'healthy' },
  ])
})
