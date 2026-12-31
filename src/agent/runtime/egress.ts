// Pose les règles de sortie sur le serveur, et crée les réseaux qu'elles reconnaissent.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { agentConfig } from '../config.ts'
import { dockerApi, dockerRequest, ignoreMissing, readText, withQuery } from '../docker/client.ts'
import { tlsPort } from './proxy.ts'
import { BUILD_BRIDGE, egressRules, PROJECT_BRIDGE } from './egress-rules.ts'

const HELPER = 'nkserv-firewall'
const HELPER_IMAGE = 'nkserv-firewall'
export const BUILD_NETWORK = 'nkserv-build'

// Choisit la variante d'iptables que Docker utilise : celle qui connaît sa chaîne DOCKER-USER.
const APPLY = `set -e
for ipt in iptables iptables-legacy; do
  command -v $ipt >/dev/null && $ipt -w -S DOCKER-USER >/dev/null 2>&1 && break
  ipt=
done
[ -n "$ipt" ] || { echo "chaîne DOCKER-USER introuvable" >&2; exit 3; }
printf '%s' "$RULES" | $ipt-restore -w --noflush
$ipt -w -C DOCKER-USER -j NKSERV-FWD 2>/dev/null || $ipt -w -I DOCKER-USER -j NKSERV-FWD
$ipt -w -C INPUT -j NKSERV-IN 2>/dev/null || $ipt -w -I INPUT -j NKSERV-IN
`

let filtered = false
export const egressFiltered = () => filtered

/** Un échec n'arrête pas l'agent : l'administrateur est averti que les sorties restent ouvertes. */
export async function applyEgressRules(): Promise<void> {
  if (!agentConfig.egress.filter) return
  try {
    const rules = egressRules({
      interfaces: await filteredInterfaces(),
      allow: agentConfig.egress.allow,
      proxyPorts: [agentConfig.proxy.port, tlsPort(agentConfig.proxy.port)],
    })
    if (process.platform === 'linux') await promisify(execFile)('sh', ['-c', APPLY], { env: { ...process.env, RULES: rules } })
    else await applyFromHelper(rules)
    filtered = true
  } catch (error) {
    filtered = false
    console.error('filtrage des sorties impossible :', (error as Error).message)
  }
}

async function filteredInterfaces(): Promise<string[]> {
  // Réseaux créés avant le filtrage : Docker ne sait pas les renommer, on vise leur interface.
  const networks = await dockerApi<any[]>('GET', withQuery('/networks', { filters: { label: ['nkserv.project'] } }))
  const older = networks
    .filter((network) => !network.Options?.['com.docker.network.bridge.name'])
    .map((network) => `br-${network.Id.slice(0, 12)}`)
  // Les tests locaux servent un dépôt Git depuis le poste : les builds doivent alors pouvoir le joindre.
  return [`${PROJECT_BRIDGE}+`, ...older, ...(agentConfig.allowPrivateGit ? [] : [`${BUILD_BRIDGE}+`])]
}

/** Docker Desktop : le noyau est dans une machine virtuelle, un conteneur de passage y pose les règles. */
async function applyFromHelper(rules: string) {
  await dockerApi('DELETE', `/containers/${HELPER}?force=1`).catch(ignoreMissing)
  // iptables n'est téléchargé qu'une fois : l'image obtenue est gardée pour les démarrages suivants.
  const ready = await dockerApi('GET', `/images/${HELPER_IMAGE}/json`).then(
    () => true,
    () => false,
  )
  if (!ready) {
    console.log('Première préparation du filtrage : téléchargement d’iptables…')
    await buildHelperImage()
  }
  await runHelper(HELPER_IMAGE, APPLY, [`RULES=${rules}`])
  await dockerApi('DELETE', `/containers/${HELPER}?force=1`)
}

async function buildHelperImage() {
  await readText(await dockerRequest('POST', '/images/create?fromImage=alpine&tag=3'))
  await runHelper('alpine:3', 'apk add -q --no-cache iptables iptables-legacy', [])
  await dockerApi('POST', `/commit?container=${HELPER}&repo=${HELPER_IMAGE}`, {})
  await dockerApi('DELETE', `/containers/${HELPER}?force=1`)
}

/** En cas d'échec le conteneur reste, avec son journal. */
async function runHelper(image: string, script: string, env: string[]) {
  await dockerApi('POST', `/containers/create?name=${HELPER}`, {
    Image: image,
    Cmd: ['sh', '-c', script],
    Env: env,
    Labels: { 'nkserv.system': '1' },
    HostConfig: { NetworkMode: 'host', CapAdd: ['NET_ADMIN', 'NET_RAW'], Memory: 128 << 20 },
  })
  await dockerApi('POST', `/containers/${HELPER}/start`)
  const { StatusCode } = await dockerApi('POST', `/containers/${HELPER}/wait`)
  if (StatusCode !== 0) throw new Error(`le conteneur ${HELPER} a échoué (code ${StatusCode}), voir son journal`)
}

const bridge = (name: string) => ({ 'com.docker.network.bridge.name': name })

export async function createNetwork(name: string, bridgeName: string, extra: object = {}, options: object = {}) {
  await dockerApi('POST', '/networks/create', {
    Name: name,
    Driver: 'bridge',
    Options: { ...bridge(bridgeName), ...options },
    ...extra,
  }).catch((error) => {
    if (error.status !== 409) throw error
  })
}

export const createProjectNetwork = (name: string, projectId: string) =>
  createNetwork(name, PROJECT_BRIDGE + projectId.replaceAll('-', '').slice(0, 12), {
    Labels: { 'nkserv.project': projectId },
  })

/** Réseau des builds : deux builds ne se voient pas. */
export const createBuildNetwork = () =>
  createNetwork(BUILD_NETWORK, `${BUILD_BRIDGE}0`, {}, { 'com.docker.network.bridge.enable_icc': 'false' })
