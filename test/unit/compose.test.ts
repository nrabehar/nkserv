import assert from 'node:assert/strict'
import { test } from 'node:test'
import './env.ts'
const { parseCompose } = await import('../../src/platform/modules/services/compose.parser.ts')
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
  périphériques: svc('devices: ["/dev/sda"]'),
  sécurité: svc('security_opt: ["seccomp=unconfined"]'),
  cgroup: svc('cgroup_parent: /'),
  'build hors du dépôt': svc('build: ../ailleurs'),
  'build depuis une adresse': svc('build: https://exemple.org/depot.git'),
  'build avec arguments': svc('build: { context: ., args: { A: b } }'),
  env_file: svc('env_file: /etc/passwd'),
  extends: svc('extends: { file: /x, service: y }'),
  provider: svc('provider: { type: x }'),
  api: svc('use_api_socket: true'),
  étiquettes: svc('labels: { "traefik.enable": "true" }'),
  hook: svc('post_start: [{command: x, privileged: true}]'),
  'plage de ports': svc('ports: ["80-90:80-90"]'),
  'port udp': svc('ports: ["53:53/udp"]'),
  'image interne': 'services:\n  web:\n    image: nkserv/abc:1\n',
  include: 'include: [/x]\n' + svc(''),
  secrets: 'secrets: { a: { file: /etc/shadow } }\n' + svc(''),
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
      ['', { context: 'api', dockerfile: 'Dockerfile' }],
      ['', { context: 'web', dockerfile: 'Dockerfile.prod' }],
      ['redis', undefined],
    ],
  )
})
