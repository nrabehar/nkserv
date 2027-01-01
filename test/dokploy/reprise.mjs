// Reprise complète d'un vrai Dokploy : remplir, reprendre, basculer, revenir, basculer encore, supprimer.
// Pour une machine jetable : voir .github/workflows/reprise-dokploy.yml.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import http from 'node:http'
import { setTimeout as sleep } from 'node:timers/promises'

const DOKPLOY = 'http://127.0.0.1:3000'
const NKSERV = 'http://127.0.0.1:3080'
const PASSWORD = 'Motdepasse-1234'
const say = (text) => console.log(`\n== ${text}`)
const docker = (args, input) => execFileSync('docker', args, { encoding: 'utf8', input, maxBuffer: 1 << 26 }).trim()

function client(base, prefix) {
  let cookie = ''
  return async (method, path, body) => {
    const response = await fetch(`${base}${prefix}${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: base, cookie },
      body: body && JSON.stringify(body),
    })
    const set = response.headers.getSetCookie()
    if (set.length) cookie = set.map((entry) => entry.split(';')[0]).join('; ')
    const text = await response.text()
    if (!response.ok) throw new Error(`${method} ${path} : ${response.status} ${text.slice(0, 400)}`)
    return text ? JSON.parse(text) : null
  }
}
async function until(what, attempt, seconds = 180) {
  let last
  for (let left = seconds / 2; left > 0; left--) {
    try {
      const found = await attempt()
      if (found) return found
    } catch (error) {
      last = error
    }
    await sleep(2000)
  }
  throw new Error(`${what} : pas obtenu en ${seconds} s. ${last?.message ?? ''}`)
}
const visit = (host, auth) =>
  new Promise((resolve) => {
    const headers = { host, ...(auth ? { authorization: `Basic ${Buffer.from(auth).toString('base64')}` } : {}) }
    http
      .get({ host: '127.0.0.1', port: 80, headers, agent: false, timeout: 8000 }, (response) => {
        let text = ''
        response.on('data', (chunk) => (text += chunk)).on('end', () => resolve(`${response.statusCode} ${text}`))
      })
      .on('error', (error) => resolve(error.message))
  })

// --- Dokploy

const dokploy = client(DOKPLOY, '/api')
const post = (path, body) => dokploy('POST', `/${path}`, body)
const swarm = (name) => docker(['ps', '-q', '--filter', `label=com.docker.swarm.service.name=${name}`])
const pg = (container, user, base, sql) =>
  docker(['exec', '-i', container, 'psql', '-v', 'ON_ERROR_STOP=1', '-qAtX', '-U', user, '-d', base], sql)
const shell = (container, script, input) => docker(['exec', '-i', container, 'sh', '-c', script], input)
const mysql = { env: 'MYSQL', client: 'mysql' }
const mariadb = { env: 'MARIADB', client: 'mariadb' }
const my = (container, { env, client: name }, base, sql) =>
  shell(container, `MYSQL_PWD="$${env}_ROOT_PASSWORD" exec ${name} -uroot -N -B ${base}`, sql)
const mongo = (container, script) =>
  shell(
    container,
    `mongosh --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --eval '${script}'`,
  )

say('Remplir Dokploy')
const owner = { email: 'patron@example.com', password: PASSWORD, name: 'Patron', lastName: 'P' }
await post('auth/sign-up/email', owner)
await post('auth/sign-in/email', owner)
const organizationId = (await dokploy('GET', '/auth/get-session')).session.activeOrganizationId
const shop = await post('project.create', { name: 'Boutique en ligne', description: '', env: 'NOM=commun' })
const environmentId = shop.environment.environmentId
const login = { databaseName: 'boutique', databaseUser: 'boutique', databasePassword: 'secret1234', environmentId }
const root = { ...login, databaseRootPassword: 'racine1234' }
const bases = {
  postgres: await post('postgres.create', { ...login, name: 'Base clients', appName: 'clients', dockerImage: 'postgres:16' }),
  mysql: await post('mysql.create', { ...root, name: 'Stock', appName: 'stock', dockerImage: 'mysql:8.4' }),
  mariadb: await post('mariadb.create', { ...root, name: 'Blog', appName: 'blog', dockerImage: 'mariadb:11.4' }),
  mongo: await post('mongo.create', {
    name: 'Documents',
    appName: 'documents',
    dockerImage: 'mongo:8',
    environmentId,
    databaseUser: 'mongo',
    databasePassword: 'secret1234',
    replicaSets: false,
  }),
  redis: await post('redis.create', {
    name: 'Cache',
    appName: 'cache',
    databasePassword: 'rsecret',
    dockerImage: 'redis:8',
    environmentId,
  }),
}
const application = async (name, appName, where, env = '') => {
  const { applicationId, appName: host } = await post('application.create', { name, appName, environmentId: where })
  await post('application.saveEnvironment', { applicationId, env, buildArgs: '', buildSecrets: '', createEnvFile: true })
  return { applicationId, host }
}
const image = (applicationId, dockerImage) =>
  post('application.saveDockerProvider', { applicationId, dockerImage, username: '', password: '', registryUrl: '' })
const domain = (applicationId, host, port) =>
  post('domain.create', {
    host,
    applicationId,
    port,
    https: false,
    certificateType: 'none',
    domainType: 'application',
    path: '/',
  })
const site = await application(
  'Site vitrine',
  'site',
  environmentId,
  [
    'WHOAMI_NAME=${{project.NOM}}',
    `DATABASE_URL=postgresql://boutique:secret1234@${bases.postgres.appName}:5432/boutique`,
    `REDIS_URL=redis://default:rsecret@${bases.redis.appName}:6379`,
  ].join('\n'),
)
await image(site.applicationId, 'traefik/whoami:latest')
await domain(site.applicationId, 'vitrine.example.com', 80)
const stack = await post('compose.create', {
  name: 'Outil interne',
  appName: 'outil',
  composeType: 'docker-compose',
  environmentId,
  composeFile: '',
})
await post('compose.update', {
  composeId: stack.composeId,
  sourceType: 'raw',
  composeFile: `services:
  web:
    image: alpine:3
    command: ["sh", "-c", "[ -f /data/origine ] || echo dokploy > /data/origine; while true; do sleep 5; done"]
    volumes:
      - fichiers:/data
volumes:
  fichiers:
`,
  env: 'CLE=valeur',
})
const client2 = await post('project.create', { name: 'Client Awa', description: '', env: '' })
const awa = client2.environment.environmentId
const nginx = await application('Nginx', 'nginx', awa)
await image(nginx.applicationId, 'nginxinc/nginx-unprivileged:1.30-alpine')
await post('mounts.create', {
  type: 'file',
  mountPath: '/etc/nginx/conf.d/default.conf',
  filePath: 'default.conf',
  content: "server { listen 8080; location / { return 200 'config montee'; } }\n",
  serviceType: 'application',
  serviceId: nginx.applicationId,
})
await domain(nginx.applicationId, 'nginx.example.com', 8080)
await post('security.create', { applicationId: nginx.applicationId, username: 'moi', password: 'court' })
// Un vrai dépôt, construit par Dokploy puis par nkserv.
const git = await application('Depuis Git', 'depuis-git', awa)
await post('application.saveGitProvider', {
  applicationId: git.applicationId,
  customGitUrl: 'https://github.com/docker/welcome-to-docker.git',
  customGitBranch: 'main',
  customGitBuildPath: '/',
  watchPaths: [],
  enableSubmodules: false,
})
await post('application.saveBuildType', {
  applicationId: git.applicationId,
  buildType: 'dockerfile',
  dockerfile: 'Dockerfile',
  dockerContextPath: '',
  dockerBuildStage: '',
  herokuVersion: '24',
  railpackVersion: '0.15.4',
  publishDirectory: null,
  isStaticSpa: false,
})
await domain(git.applicationId, 'git.example.com', 3000)
// Des fichiers Compose durcis, comme en production. Le collecteur, créé en premier, ne démarre pas sans la base de l'autre.
const pile = async (name, appName, composeFile) => {
  const { composeId } = await post('compose.create', {
    name,
    appName,
    composeType: 'docker-compose',
    environmentId: awa,
    composeFile: '',
  })
  await post('compose.update', { composeId, sourceType: 'raw', composeFile, env: 'MDP=mot-durci' })
  return composeId
}
const DURCI = `x-durci: &durci
  image: postgres:16-alpine
  security_opt: ["no-new-privileges:true"]
  cap_drop: [ALL]
  networks: [dokploy-network]
networks:
  dokploy-network: { external: true }
`
const collecteur = await pile(
  'Collecteur',
  'collecteur',
  `${DURCI}services:
  collecteur:
    <<: *durci
    read_only: true
    tmpfs: [/tmp]
    environment: { PGPASSWORD: "\${MDP:?requis}" }
    command: ["sh", "-c", "psql -h coffre-base -U postgres -tc 'select n from pret' > /tmp/lu || exit 1; sleep 100000"]
`,
)
const coffre = await pile(
  'Coffre',
  'coffre',
  `${DURCI}services:
  coffre-base:
    <<: *durci
    cap_add: [CHOWN, DAC_OVERRIDE, FOWNER, SETGID, SETUID]
    shm_size: 128m
    environment: { POSTGRES_PASSWORD: "\${MDP:?requis}" }
    configs: [{ source: role, target: /docker-entrypoint-initdb.d/10-role.sql }]
    volumes: ["coffre:/var/lib/postgresql/data"]
    healthcheck: { test: [CMD-SHELL, 'pg_isready -h 127.0.0.1 -U "$\${POSTGRES_USER:-postgres}"'], interval: 2s, retries: 30 }
  coffre-migrate:
    <<: *durci
    restart: 'no'
    environment: { PGPASSWORD: "\${MDP:?requis}" }
    command: ["psql", "-h", "coffre-base", "-U", "postgres", "-c", "create table if not exists pret(n int); insert into pret values(7)"]
    depends_on: { coffre-base: { condition: service_healthy } }
configs:
  role: { content: "create role lecteur;" }
volumes:
  coffre:
`,
)
// Un fichier Compose suivi dans un dépôt. ADRESSE, dans ses variables, ne doit pas l'emporter sur celle du fichier.
const DEPOT_ENV = 'OBLIGATOIRE=mot-depot\nADRESSE=127.0.0.1'
const { composeId: depot } = await post('compose.create', {
  name: 'Depot suivi',
  appName: 'depot-suivi',
  composeType: 'docker-compose',
  environmentId: awa,
  composeFile: '',
})
await post('compose.update', {
  composeId: depot,
  sourceType: 'git',
  customGitUrl: 'https://github.com/nrabehar/nkserv.git',
  customGitBranch: process.env.BRANCH ?? 'main',
  composePath: './test/dokploy/depot/deploy/compose.yml',
  env: DEPOT_ENV,
})
await post('domain.create', {
  host: 'depot.example.com',
  composeId: depot,
  serviceName: 'web-depot',
  port: 8000,
  https: false,
  certificateType: 'none',
  domainType: 'compose',
  path: '/',
})
// Deux applications GitHub sur le même compte : chacune doit garder ses clés.
const secret = []
for (const name of ['secret-un', 'secret-deux']) {
  const app = await application(name, name, awa)
  await image(app.applicationId, 'traefik/whoami:latest')
  await domain(app.applicationId, `${name}.example.com`, 80)
  secret.push(app)
}

say('Déployer dans Dokploy')
for (const [type, base] of Object.entries(bases)) await post(`${type}.deploy`, { [`${type}Id`]: base[`${type}Id`] })
for (const { applicationId } of [site, nginx, git, ...secret]) await post('application.deploy', { applicationId })
await post('compose.deploy', { composeId: stack.composeId })
await post('compose.deploy', { composeId: coffre })
await post('compose.deploy', { composeId: depot })

// Un second compte : l'invitation passerait par un courriel, on écrit ce que Dokploy écrirait.
pg(
  swarm('dokploy-postgres'),
  'dokploy',
  'dokploy',
  `insert into "user"(id,email,email_verified,"createdAt",updated_at) values('awa','awa@example.com',true,now()::text,now());
insert into account(id,account_id,provider_id,user_id,password,created_at,updated_at) select 'cawa','awa','credential','awa',password,now(),now() from account where password is not null limit 1;
insert into member(id,organization_id,user_id,role,created_at,"accesedProjects") values('m1','${organizationId}','awa','member',now(),array['${client2.project.projectId}']);`,
)
await until('images des dépôts privés', () => secret.every(({ host }) => swarm(host)), 300)
for (const [index, { applicationId }] of secret.entries()) {
  const pem = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs1', format: 'pem' })
  pg(
    swarm('dokploy-postgres'),
    'dokploy',
    'dokploy',
    `insert into git_provider("gitProviderId",name,"providerType","createdAt","organizationId","userId") select 'gp${index}','app','github',now()::text,'${organizationId}',id from "user" where email='${owner.email}';
insert into github("githubId","gitProviderId","githubAppName","githubAppId","githubClientId","githubClientSecret","githubInstallationId","githubPrivateKey","githubWebhookSecret") values('gh${index}','gp${index}','https://github.com/apps/essai-${index}',${index + 1},'Iv1.essai${index}','s','${index + 1}','${pem}','secret${index}');
update application set "sourceType"='github',"githubId"='gh${index}',owner='exemple',repository='prive-${index}',branch='main',"buildType"='dockerfile' where "applicationId"='${applicationId}';`,
  )
}
const inside = (name) => docker(['ps', '-q', '--filter', `label=com.docker.compose.service=${name}`])
await until('base durcie', () => shell(inside('coffre-base'), 'psql -U postgres -tAc "select count(*) from pret"') === '1', 300)
await post('compose.deploy', { composeId: collecteur })
await until('dépôt suivi', async () => (await visit('depot.example.com')).includes('depot-repris'), 400)
await until('collecteur', () => shell(inside('collecteur'), 'cat /tmp/lu').trim() === '7', 300)
const ROWS = 'with recursive n as (select 1 i union all select i+1 from n where i<900)'
await until('PostgreSQL', () => {
  pg(swarm(bases.postgres.appName), 'boutique', 'boutique', 'create table if not exists c(id serial primary key, t text);')
  return true
})
pg(
  swarm(bases.postgres.appName),
  'boutique',
  'boutique',
  "insert into c(t) select 'ligne '||g from generate_series(1,5000) g; create extension pgcrypto;",
)
for (const [name, tools] of [
  ['mysql', mysql],
  ['mariadb', mariadb],
]) {
  const at = () => swarm(bases[name].appName)
  await until(name, () => my(at(), tools, 'boutique', 'create table if not exists pret(n int); select 1') === '1')
  // L'image redémarre le serveur une fois initialisé.
  await sleep(5000)
  await until(name, () => my(at(), tools, 'boutique', 'select 1') === '1')
  my(
    at(),
    tools,
    'boutique',
    `create table c(id int primary key auto_increment, t varchar(50)); insert into c(t) ${ROWS} select concat('ligne ',i) from n; create view v as select count(*) n from c; create trigger tr before insert on c for each row set new.t=upper(new.t); create database annexe; create table annexe.a(n int); insert into annexe.a values(1),(2);`,
  )
}
await until('MongoDB', () => mongo(swarm(bases.mongo.appName), 'db.getSiblingDB("docs").c.countDocuments()') === '0')
mongo(
  swarm(bases.mongo.appName),
  'db.getSiblingDB("docs").c.insertMany([...Array(300).keys()].map((n) => ({ n }))); db.getSiblingDB("autre").x.insertOne({ n: 7 })',
)
await until('Redis', () => shell(swarm(bases.redis.appName), 'redis-cli --no-auth-warning -a rsecret set cle avant') === 'OK')
await until(
  'sites dans Dokploy',
  async () => {
    const [a, b] = [await visit('vitrine.example.com'), await visit('git.example.com')]
    return a.includes('Name: commun') && b.startsWith('200')
  },
  600,
)

// --- nkserv

say('Reprendre dans nkserv')
const nkserv = client(NKSERV, '/api')
await nkserv('POST', '/setup', { code: process.env.CODE, email: owner.email, password: 'Autre-mot-de-passe-9' })
const step = async (path, body = {}, seconds = 1200) => {
  await nkserv('POST', `/admin/dokploy/${path}`, body)
  const state = await until(
    path,
    async () => {
      const current = await nkserv('GET', '/admin/dokploy')
      return !current.job.running && current
    },
    seconds,
  )
  console.log(state.journal.map((entry) => `${entry.at.slice(11, 19)} ${entry.line}`).join('\n'))
  for (const item of state.items)
    console.log(' ', item.project, '/', item.name, item.status, item.error ?? '', item.notes.join(' ; '))
  assert.equal(state.job.error, undefined)
  assert.deepEqual(
    state.items.filter((item) => item.status !== 'repris' || item.error).map((item) => item.name),
    [],
  )
  return state
}
// Arrêtée en route, elle rend la main sans rien laisser « en cours », puis repart.
await nkserv('POST', '/admin/dokploy/reprise', {})
await until(
  'premier service',
  async () => (await nkserv('GET', '/admin/dokploy')).items.some((item) => item.status === 'en cours'),
  300,
)
await nkserv('POST', '/admin/dokploy/arret', {})
const halted = await until(
  'arrêt',
  async () => {
    const current = await nkserv('GET', '/admin/dokploy')
    return !current.job.running && current
  },
  180,
)
assert.match(halted.job.error, /demande/)
assert.ok(!halted.items.some((item) => item.status === 'en cours'))
// Une variable manque : la création s'arrête au milieu. Une fois corrigée, « Réessayer » n'oublie ni domaine ni réglage.
const setEnv = (env) =>
  pg(swarm('dokploy-postgres'), 'dokploy', 'dokploy', `update compose set env='${env}' where "composeId"='${depot}'`)
setEnv('ADRESSE=127.0.0.1')
await nkserv('POST', '/admin/dokploy/reprise', {})
const partial = await until(
  'reprise partielle',
  async () => {
    const current = await nkserv('GET', '/admin/dokploy')
    return !current.job.running && current
  },
  1200,
)
assert.deepEqual(
  partial.items.filter((item) => item.status !== 'repris').map((item) => `${item.name} : ${item.error}`),
  ['depot-suivi : Compose : variable « OBLIGATOIRE » absente de l’onglet Environnement du service'],
)
setEnv(DEPOT_ENV)
const prepared = await step('reprise')
assert.equal(prepared.phase, 'préparé')
assert.match(await visit('vitrine.example.com'), /Name: commun/, 'Dokploy sert toujours les sites')
const rebuilt = prepared.items.find((item) => item.name === 'depuis-git')
assert.ok(!rebuilt.notes.some((note) => note.includes('image construite par Dokploy')), 'nkserv construit lui-même le dépôt')

const linked = pg(
  'nkserv-postgres',
  'nkserv',
  'nkserv',
  'select s.name, c.app_name, c.installation_id from services s join git_connections c on c.id = s.git_connection_id order by 2',
)
assert.equal(linked, 'secret-un|essai-0|1\nsecret-deux|essai-1|2', 'chaque dépôt garde sa propre application GitHub')

const own = (name) => docker(['ps', '-q', '--filter', `name=^/?nk-.*-${name}$`])
const lines = (text) => text.split('\n').join(' ')
async function check(cache, rows) {
  // Sans connexion gardée ouverte : elle cacherait une panne des noms réseau.
  docker(['restart', '-t', '3', 'nkserv-traefik'])
  await until('sites dans nkserv', async () => (await visit('vitrine.example.com')).includes('Name: commun'), 60)
  for (const name of ['secret-un', 'secret-deux']) assert.match(await visit(`${name}.example.com`), /^200/, name)
  assert.match(await visit('nginx.example.com'), /^401/)
  assert.match(await visit('nginx.example.com', 'moi:court'), /config montee/)
  await until('fichier Compose du dépôt', async () => (await visit('depot.example.com')).includes('depot-repris'), 90)
  await until('dépôt', async () => (await visit('git.example.com')).startsWith('200'), 60)
  assert.equal(pg(own('base-clients'), 'postgres', 'app', 'select count(*) from c'), String(rows))
  for (const [name, tools] of [
    ['stock', mysql],
    ['blog', mariadb],
  ])
    assert.equal(
      lines(
        my(
          own(name),
          tools,
          'app',
          'select count(*) from c; select n from v; select t from c where id=900; select count(*) from annexe.a;',
        ),
      ),
      '900 900 ligne 900 2',
      name,
    )
  assert.equal(mongo(own('documents'), 'db.getSiblingDB("docs").c.countDocuments()'), '300')
  assert.equal(mongo(own('documents'), 'db.getSiblingDB("autre").x.findOne().n'), '7')
  assert.equal(shell(own('cache'), 'redis-cli --no-auth-warning -a "$REDIS_PASSWORD" get cle'), cache)
  assert.equal(shell(own('web'), 'cat /data/origine'), 'dokploy')
  await until('collecteur dans nkserv', () => shell(own('collecteur'), 'cat /tmp/lu').trim().startsWith('7'), 90)
  assert.match(
    docker(['inspect', '-f', '{{.HostConfig.ReadonlyRootfs}} {{.HostConfig.CapDrop}}', own('collecteur')]),
    /^true \[(CAP_)?ALL\]/,
  )
  assert.equal(shell(own('coffre-base'), `psql -U postgres -tAc "select count(*) from pg_roles where rolname='lecteur'"`), '1')
}

say('Basculer, avec des données de dernière minute')
const last = (value) => {
  pg(swarm(bases.postgres.appName), 'boutique', 'boutique', "insert into c(t) values('derniere minute')")
  shell(swarm(bases.redis.appName), `redis-cli --no-auth-warning -a rsecret set cle ${value}`)
}
last('un')
assert.equal((await step('bascule')).phase, 'basculé')
await check('un', 5001)

say('Un service tombé après la bascule se voit et se répare depuis l’administration')
const taken = (await nkserv('GET', '/admin/dokploy')).items
const serviceOf = (name) => taken.find((item) => item.name === name).serviceId
const broken = async () => (await nkserv('GET', '/admin/dokploy')).items.find((item) => item.name === 'collecteur').error
assert.equal(await broken(), undefined)
await nkserv('POST', `/services/${serviceOf('coffre')}/stop`, {})
docker(['restart', '-t', '1', own('collecteur')])
await until('panne affichée', broken, 120)
await nkserv('POST', `/services/${serviceOf('coffre')}/start`, {})
await until('base revenue', () => own('coffre-base'), 60)
await step('reparation')
await until('collecteur réparé', () => shell(own('collecteur'), 'cat /tmp/lu').trim().startsWith('7'), 90)
const { kept } = await nkserv('POST', '/admin/limits/reset', {})
for (const { email, overrides } of (await nkserv('GET', '/admin')).users) {
  const over = kept.find((entry) => entry.email === email)?.over
  console.log(' ', email, over ? `dépasse son offre : ${over.join(', ')}` : 'suit son offre')
  assert.equal(Object.keys(overrides).length > 0, !!over, 'les limites suivent l’offre, sauf si les services n’y tiennent pas')
}

say('Un compte repris se connecte avec son mot de passe Dokploy')
const guest = client(NKSERV, '/api')
await guest('POST', '/login', { email: 'awa@example.com', password: PASSWORD })
assert.deepEqual(
  (await guest('GET', '/projects')).map((project) => project.name),
  ['client-awa'],
)

say('Revenir à Dokploy')
assert.equal((await step('retour')).phase, 'préparé')
await until('sites revenus dans Dokploy', async () => (await visit('vitrine.example.com')).includes('Name: commun'), 90)
await until('interface de Dokploy', async () => (await fetch(DOKPLOY)).ok, 90)

say('Basculer de nouveau, puis supprimer Dokploy')
// Relancé avant sa base, il a pu tomber dans Dokploy : personne ne l'a arrêté, il doit donc repartir dans nkserv.
const fallen = inside('collecteur')
if (fallen) docker(['stop', '-t', '1', fallen])
await until('Redis de Dokploy', () => swarm(bases.redis.appName))
last('deux')
await step('bascule')
const removed = await step('suppression', { confirm: 'dokploy', erase: true })
assert.equal(removed.phase, 'supprimé')
assert.deepEqual(removed.left, [])
assert.equal(docker(['service', 'ls', '-q']), '')
await check('deux', 5002)
say('Tout est vérifié')
