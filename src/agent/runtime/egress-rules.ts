// Règles de sortie : le code d'un utilisateur atteint internet, pas le réseau privé ni le serveur.

/** Préfixe d'interface des réseaux créés par nkserv, reconnu par les règles. */
export const PROJECT_BRIDGE = 'nkp'
export const BUILD_BRIDGE = 'nkb'

const PRIVATE_RANGES = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '169.254.0.0/16', '100.64.0.0/10']

export type EgressOptions = {
  /** Interfaces à filtrer ; « + » à la fin vaut pour toute la famille. */
  interfaces: string[]
  /** Adresses privées que les applications ont le droit de joindre. */
  allow: string[]
  /** Ports publics du proxy : une application peut appeler une autre par son adresse. */
  proxyPorts: number[]
}

/** Format iptables-restore : les deux chaînes de nkserv sont remplacées d'un seul coup. */
export function egressRules({ interfaces, allow, proxyPorts }: EgressOptions): string {
  const each = (rules: (name: string) => string[]) => interfaces.flatMap(rules)
  const dns = (chain: string, name: string) => ['udp', 'tcp'].map((p) => `-A ${chain} -i ${name} -p ${p} --dport 53 -j RETURN`)
  return [
    '*filter',
    ':NKSERV-FWD - [0:0]',
    ':NKSERV-IN - [0:0]',
    '-A NKSERV-FWD -m conntrack --ctstate ESTABLISHED,RELATED -j RETURN',
    ...each((name) => [
      // Entre conteneurs d'un même projet. Docker sépare déjà les réseaux entre eux.
      `-A NKSERV-FWD -i ${name} -o ${name} -j RETURN`,
      ...dns('NKSERV-FWD', name),
      ...proxyPorts.map(
        (port) => `-A NKSERV-FWD -i ${name} -p tcp -m conntrack --ctstate DNAT --ctorigdstport ${port} -j RETURN`,
      ),
      ...allow.map((range) => `-A NKSERV-FWD -i ${name} -d ${range} -j RETURN`),
      ...PRIVATE_RANGES.map((range) => `-A NKSERV-FWD -i ${name} -d ${range} -j DROP`),
    ]),
    '-A NKSERV-IN -m conntrack --ctstate ESTABLISHED,RELATED -j RETURN',
    // Vers le serveur lui-même, quelle que soit son adresse.
    ...each((name) => [...dns('NKSERV-IN', name), `-A NKSERV-IN -i ${name} -j DROP`]),
    'COMMIT',
    '',
  ].join('\n')
}

export function parseAllowList(value = ''): string[] {
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      if (!/^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?$/.test(entry))
        throw new Error(`NKSERV_EGRESS_ALLOW : adresse invalide « ${entry} »`)
      return entry
    })
}
